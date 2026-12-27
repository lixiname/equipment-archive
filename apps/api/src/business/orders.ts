import { sql, first, log, type Conn } from '../db/database.js'
import { type Input, type User, type Line } from '../contracts.js'
import { check } from './rules.js'
import { saveFile } from './files.js'

export const padded = (value: number, len = 2) => String(value).padStart(len, '0')
export async function addBatch(c: Conn, lineId: string) {
  const b = await first(
    c,
    sql`insert into test_batch(line_id,seq)
 select ${lineId},coalesce(max(seq),0)+1 from test_batch where line_id=${lineId} returning id`,
  )
  return b.id as string
}
async function addDevices(c: Conn, lineId: string, order: string, seq: number, n: number, batchId: string) {
  const prefix = 'EQ-' + order.replace(/^SO-/, '') + '-' + padded(seq) + '-'
  await c.execute(sql`insert into device(line_id,batch_id,seq,code)
 select ${lineId},${batchId},s,${prefix}::text||lpad(s::text,greatest(3,length(s::text)), '0')
 from (select g + (select coalesce(max(seq),0) from device where line_id=${lineId}) s from generate_series(1,${n}::int) as g) nums`)
}
export async function createOrder(c: Conn, u: User, x: Input<'createOrder'>) {
  const code = x.code.toUpperCase().replace(/^SO-/, '')
  check(!x.due || x.due >= x.ordered, '计划发货日不能早于订单日期')
  check(new Set(x.lines.map((l) => l.model.toUpperCase())).size === x.lines.length, '同型号请合并为一行')
  const order = await first(
    c,
    sql`insert into sales_order(code,customer,ordered,due,created_by) values(${'SO-' + code},${x.customer},${x.ordered},${x.due},${u.id}) returning id`,
  )
  for (const file of x.evidence)
    await c.execute(sql`insert into order_evidence values(${order.id},${await saveFile(c, u, file)})`)
  // 受理与发布按类别互斥，整张订单中同类别的行使用同一版。
  const categories = new Map<string, number>()
  for (const name of [...new Set(x.lines.map((l) => l.category))].sort()) {
    const current = await first(
      c,
      sql`select current_rule from product_category where name=${name} for share`,
    )
    check(current, '未定义产品类别 ' + name)
    categories.set(name, current.current_rule)
  }
  for (const [i, l] of x.lines.entries()) {
    const key = l.model.toUpperCase()
    await c.execute(
      sql`insert into model(code,category,rule) values(${key},${l.category},${categories.get(l.category)}) on conflict(code) do nothing`,
    )
    const model = await first(c, sql`select * from model where code=${key}`)
    check(model.category === l.category, key + ' 已归入' + model.category)
    const row = await first(
      c,
      sql`insert into order_line(order_id,model_id,seq,kind,requirement,category,rule)
    values(${order.id},${model.id},${i + 1},${l.kind},${l.requirement},${l.category},${categories.get(l.category)}) returning id`,
    )
    await addDevices(c, row.id, code, i + 1, l.quantity, await addBatch(c, row.id))
    await log(c, u.id, row.id, '受理订单', key + ' · ' + l.quantity + ' 台，预分设备码并创建 B01')
  }
  return { id: order.id as string }
}
export async function quantity(c: Conn, l: Line, x: Input<'quantity'>) {
  check(x.add > 0 !== x.cancel.length > 0, '请分别办理增订与减量')
  if (x.add) {
    check(l.quantity + x.add <= 500, '单行最多 500 台')
    // 已实测批次不能把新增设备视作已测。
    const empty = l.batches.find((b) => !b.result)
    await addDevices(c, l.id, l.order, l.seq, x.add, empty?.id ?? (await addBatch(c, l.id)))
    return '增订 ' + x.add + ' 台 · ' + x.reason
  }
  const targets = l.devices.filter((d) => !d.voided && x.cancel.includes(d.id))
  check(targets.length === x.cancel.length, '请选择本行有效设备，不能重复')
  await c.execute(
    sql`update device set voided_at=now() where line_id=${l.id} and id in (${sql.join(
      x.cancel.map((id) => sql`${id}`),
      sql`,`,
    )})`,
  )
  return '作废 ' + targets.map((d) => d.code).join('、') + ' · ' + x.reason
}
