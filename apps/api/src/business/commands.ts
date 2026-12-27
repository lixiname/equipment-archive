import { sql, first, rows, log, type Conn } from '../db/database.js'
import type { User, Mutation, Input } from '../contracts.js'
import { readLines } from './read.js'
import { allow, check, conflict, validateValues } from './rules.js'
import { approve, applyBaseline, setDocs } from './catalog.js'
import { quantity, addBatch, padded } from './orders.js'
import { saveFile } from './files.js'
import { api } from '../contracts.js'
type Request = { [K in Mutation]: { action: K; data: Input<K> } }[Mutation]

// 所有子表命令先获取所属行的写锁。同一事务内核对读到的版本、归档状态和实际业务条件。
export async function changeLine(c: Conn, u: User, req: Request) {
  const { action, data: x } = req
  const permissions = api[action].access
  allow(Array.isArray(permissions) && permissions.some((p) => u.caps.includes(p)))
  if (action === 'amend' && x.shared) {
    // 跨行修改订单抬头时固定加锁顺序，避免两位业助从不同明细同时操作。
    const lines = await rows(
      c,
      sql`select id,version,archived_at from order_line
    where order_id=(select order_id from order_line where id=${x.lineId}) order by id for update`,
    )
    const expected = new Map(x.shared.siblings.map((v) => [v.lineId, v.version]))
    if (lines.length !== expected.size || lines.some((r) => expected.get(r.id) !== r.version)) conflict()
    check(
      lines.every((r) => !r.archived_at),
      '本单已有归档行，不能改写整单客户和发货计划',
    )
  }
  const head = await first(
    c,
    sql`select version,archived_at from order_line where id=${x.lineId} for update`,
  )
  check(head, '找不到订单行')
  if (head.version !== x.version) conflict()
  if (action === 'unlock') check(head.archived_at, '本行尚未归档')
  else if (head.archived_at && action !== 'baseline' && action !== 'print')
    conflict('本行已归档，如需更正请研发部先解锁')
  const [l] = await readLines(c, x.lineId)
  check(l.quantity || action === 'quantity', '全部设备均已失效')
  const devices = l.devices.filter((d) => !d.voided)
  const event = (action: string, text = '') => log(c, u.id, l.id, action, text)
  const activeBatch = (id: string) => {
    const b = l.batches.find((b) => b.id === id)
    check(b && devices.some((d) => d.batchId === id), '请选择本行有有效设备的批次')
    return b
  }
  switch (action) {
    case 'amend': {
      if (x.shared) {
        check(!x.shared.due || x.shared.due >= l.ordered, '计划发货日不能早于订单日期')
        await c.execute(
          sql`update sales_order set customer=${x.shared.customer},due=${x.shared.due} where id=${l.orderId}`,
        )
        const touched = await rows(
          c,
          sql`update order_line set version=version+1,updated_at=now() where order_id=${l.orderId} and id<>${l.id} returning id`,
        )
        for (const id of [l.id, ...touched.map((r) => r.id)])
          await log(
            c,
            u.id,
            id,
            '更新订单信息',
            l.customer +
              ' → ' +
              x.shared.customer +
              ' · 计划发货日 ' +
              (l.due || '未填') +
              ' → ' +
              (x.shared.due || '未填'),
          )
      }
      if (l.kind !== x.kind || l.requirement !== x.requirement) {
        await c.execute(
          sql`update order_line set kind=${x.kind},requirement=${x.requirement} where id=${l.id}`,
        )
        await event('更正订购要求', l.kind + ' ' + l.requirement + ' → ' + x.kind + ' ' + x.requirement)
      }
      break
    }
    case 'quantity':
      await event('调整数量', await quantity(c, l, x))
      break
    case 'docs':
      await event('确认研发资料', await setDocs(c, u, l, x.documents))
      break
    case 'baseline':
      await event('提炼并批准基线', await approve(c, u, l, x.name))
      break
    case 'useBaseline':
      await event('选择起始基线', await applyBaseline(c, u, l, x.baselineId))
      break
    case 'build': {
      const fields = l.policy.fields.filter((f) => f.stage === '制造')
      const spec = validateValues(l.policy, '制造', x.spec)
      check(
        !l.batches.some((b) => b.result) || fields.every((f) => !f.required || spec[f.name]),
        '已有测试记录，不能清空制造必填项',
      )
      await c.execute(
        sql`insert into actual_configuration values(${l.id},${JSON.stringify(spec)}::jsonb) on conflict(line_id) do update set values_json=excluded.values_json`,
      )
      await event(
        '记录实装',
        fields
          .map((f) => f.name)
          .filter((k) => l.spec[k] !== spec[k])
          .map((k) => k + ' ' + (l.spec[k] || '—') + ' → ' + (spec[k] || '—'))
          .join('，'),
      )
      break
    }
    case 'split': {
      const b = activeBatch(x.batchId)
      const from = devices.filter((d) => d.batchId === b.id)
      const selected = from.filter((d) => x.devices.includes(d.id))
      check(!b.result, '仅未测批次可以拆分')
      check(
        selected.length === x.devices.length && selected.length < from.length,
        '请从同一批次选择部分设备',
      )
      const next = await addBatch(c, l.id)
      for (const d of selected) await c.execute(sql`update device set batch_id=${next} where id=${d.id}`)
      await event(
        '拆分测试批次',
        '从 B' + padded(b.seq) + ' 移出 ' + selected.map((d) => d.code).join('、'),
      )
      break
    }
    case 'test': {
      const b = activeBatch(x.batchId)
      check(!l.progress[1].missing.length, '请先填完制造参数')
      check(
        /^\d+(\.\d+)?([/，, ]+\d+(\.\d+)?){0,2}$/.test(x.result.current),
        '运行电流请填数字，三相可用斜杠分隔',
      )
      const extras = validateValues(l.policy, '测试', x.result.extras || {})
      for (const field of l.policy.fields.filter((f) => f.stage === '测试' && f.required))
        check(extras[field.name], '请填写测试指标 ' + field.name)
      x.result.extras = extras
      await c.execute(
        sql`update test_batch set result=${JSON.stringify(x.result)}::jsonb, revision=revision+1,tested_at=now(),tested_by=${u.id} where id=${b.id}`,
      )
      await event(
        b.revision ? '原批复测' : '记录测试',
        'B' +
          padded(b.seq) +
          ' · 第 ' +
          (b.revision + 1) +
          ' 次 · ' +
          (x.result.passed ? '合格' : '不合格'),
      )
      break
    }
    case 'print':
    case 'label': {
      const ids = action === 'label' ? [x.deviceId] : x.devices
      const targets = devices.filter((d) => ids.includes(d.id))
      check(targets.length === ids.length, '设备不在本行、已失效或重复')
      for (const d of targets) {
        check(activeBatch(d.batchId).result?.passed, '本批测试合格后才能打印和贴码')
        if (action === 'print') {
          await c.execute(
            sql`insert into label_event(device_id,actor,action) values(${d.id},${u.id},'打印')`,
          )
        } else {
          const pass = x.secure && x.legible && x.scanned === d.code
          check(pass || x.reason, '核验未通过，请填写失败原因')
          await c.execute(
            sql`insert into label_event(device_id,actor,action,scanned,reason) values(${d.id},${u.id},${pass ? '通过' : '失败'},${x.scanned},${x.reason})`,
          )
          await event(
            pass ? '贴码核验通过' : '贴码核验失败',
            d.code + ' · 实读 ' + x.scanned + ' ' + x.reason,
          )
        }
      }
      if (action === 'print') await event('打印标签', targets.map((d) => d.code).join('、'))
      break
    }
    case 'warehouse': {
      check(x.keep.length + x.images.length <= 30, '每行最多保存 30 张照片')
      check(
        x.keep.every((id) => l.warehouse.photos.some((p) => p.id === id)),
        '照片不属于本行',
      )
      const extras = validateValues(l.policy, '入库', x.extras || {})
      await c.execute(sql`insert into warehouse(line_id,weight,medium,note,extras) values(${l.id},${x.weight},${x.medium},${x.note},${JSON.stringify(extras)}::jsonb)
    on conflict(line_id) do update set weight=excluded.weight,medium=excluded.medium,note=excluded.note,extras=excluded.extras`)
      for (const p of l.warehouse.photos)
        if (!x.keep.includes(p.id)) await c.execute(sql`delete from warehouse_photo where asset_id=${p.id}`)
      for (const img of x.images) {
        check(!img.deviceId || devices.some((d) => d.id === img.deviceId), '照片只能关联本行有效设备')
        await c.execute(
          sql`insert into warehouse_photo values(${l.id},${await saveFile(c, u, img.file, true)},${img.deviceId})`,
        )
      }
      await event('登记入库资料', '本次保留 ' + (x.keep.length + x.images.length) + ' 张照片')
      break
    }
    case 'archive': {
      check(l.done === l.total, '尚缺 ' + l.progress.flatMap((p) => p.missing).join('、'))
      await c.execute(sql`update order_line set archived_by=${u.id},archived_at=now() where id=${l.id}`)
      await event('确认归档', l.model + ' · ' + l.quantity + ' 台')
      break
    }
    case 'unlock': {
      await c.execute(sql`update order_line set archived_by=null,archived_at=null where id=${l.id}`)
      await event('解锁订单行', x.reason)
      break
    }
  }
  if (action !== 'baseline' && action !== 'print') {
    const r = await first(
      c,
      sql`update order_line set version=version+1,updated_at=now() where id=${l.id} and version=${x.version} returning version`,
    )
    if (!r) conflict()
  }
  return { ok: true }
}
