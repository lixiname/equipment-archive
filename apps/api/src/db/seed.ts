import { PDFDocument } from 'pdf-lib'
import { PNG } from 'pngjs'
import { db, first, sql, log, type Conn } from './database.js'
import { demo } from '../config.js'
import { hashPassword } from '../access.js'
import { publish, setDocs, approve } from '../business/catalog.js'
import { createOrder, padded } from '../business/orders.js'
import { readLines } from '../business/read.js'
import { saveFile } from '../business/files.js'
import type { User, Upload, Input } from '../contracts.js'
import { readRules } from '../business/categories.js'
import { businessDate } from '../business/rules.js'

async function examples() {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([540, 680])
  page.drawText('DEMO   /   FILTER SERIES', { x: 45, y: 590, size: 19 })
  page.drawText('Sample attachment for document version testing.', { x: 45, y: 530, size: 13 })
  const sheet: Upload = {
    name: '系列说明书-演示.pdf',
    data: Buffer.from(await pdf.save()).toString('base64'),
    mime: 'application/pdf',
  }
  const png = new PNG({ width: 600, height: 400 })
  // 合成图仅用于本地附件读写测试。
  for (let y = 0; y < 400; y++)
    for (let x = 0; x < 600; x++) {
      const frame =
        ((x === 50 || x === 550) && y >= 50 && y <= 350) || ((y === 50 || y === 350) && x >= 50 && x <= 550)
      const shape =
        Math.abs(Math.hypot(x - 300, y - 200) - 108) < 2 ||
        Math.abs(Math.hypot(x - 300, y - 200) - 69) < 2 ||
        x === 300 ||
        y === 200
      png.data.writeUInt32BE(
        shape || frame ? 0x24529fff : x % 25 === 0 || y % 25 === 0 ? 0xd9e4f7ff : 0xf7faffff,
        (y * 600 + x) * 4,
      )
    }
  const image: Upload = {
    name: '演示附件.png',
    data: PNG.sync.write(png).toString('base64'),
    mime: 'image/png',
  }
  return { image, sheet }
}
async function addUser(
  t: Conn,
  login: string,
  name: string,
  roles: string[],
  password: string | null = null,
) {
  const row = await first(
    t,
    sql`insert into app_user(login,name,demo,password_hash) values(${login},${name},${!password},${password}) returning id`,
  )
  for (const role of roles) await t.execute(sql`insert into user_role values(${row.id},${role})`)
  return row.id as string
}
const profiles: [string, string, string[]][] = [
  ['demo', '林知远', ['assistant', 'engineer', 'production', 'manager', 'archive', 'sales', 'admin']],
  ['assistant', '徐宁', ['assistant']],
  ['engineer', '顾铭', ['engineer', 'archive']],
  ['production', '陈涛', ['production']],
  ['sales', '沈婧', ['sales']],
  ['service', '吴越', ['service']],
  ['manager', '周平', ['manager']],
  ['admin', '苏晴', ['admin']],
]
export async function seed() {
  await db.transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(522614303)`)
    if (!demo) {
      if (!(await first(t, sql`select id from app_user where not demo limit 1`))) {
        if (!process.env.ADMIN_PASSWORD) throw Error('首次启动请设置 ADMIN_PASSWORD')
        await addUser(t, 'admin', '系统管理员', ['admin'], await hashPassword(process.env.ADMIN_PASSWORD))
      }
      return
    }
    if (await first(t, sql`select id from app_user limit 1`)) return
    if (await first(t, sql`select id from sales_order limit 1`)) throw Error('演示数据只能写入空库')
    const actors: Record<string, string> = {}
    for (const [login, name, roles] of profiles) actors[login] = await addUser(t, login, name, roles)
    const u: User = {
      id: actors.engineer,
      login: 'engineer',
      name: '顾铭',
      roles: ['engineer', 'archive'],
      caps: ['tech', 'archive', 'unlock'],
    }
    const { sheet, image } = await examples()
    const rules = await readRules(t)
    const codes = [
      'MSK-P581',
      'FT-3200',
      'MD-2060',
      'MSK-P750',
      'FS-5012',
      'FT-1800',
      'MD-3050',
      'MSK-P220',
    ]
    const category = (model: string) => (model.startsWith('MD-') ? ('泵浦' as const) : ('过滤机' as const))
    for (const model of codes)
      await t.execute(sql`insert into model(code,category) values(${model},${category(model)})`)
    const versions: Record<string, string> = {}
    for (const purpose of ['说明书', '尺寸图', '加工图', '曲线图'] as const) {
      for (const v of ['V1.0', 'V1.1']) {
        const models = codes.filter((m) =>
          rules.find((r) => r.category === category(m))!.docs.includes(purpose),
        )
        const doc = await publish(t, u, {
          purpose,
          name: '通用系列' + purpose,
          models,
          edition: v,
          visibility: ['说明书', '尺寸图'].includes(purpose) ? '销售可查' : '内部',
          files: [purpose === '说明书' ? sheet : image],
        })
        versions[purpose + v] = doc.id
      }
    }
    const clients = [
      '苏州澄岳精密科技',
      '昆山瑞联电子',
      '东莞华臻五金',
      '无锡恒晟表面处理',
      '宁波远航新材料',
      '常州科润环保',
      '嘉兴新源电子',
      '深圳凯泽电路',
      '上海启元半导体',
      '杭州启明机械',
      '南通思博科技',
      '佛山德润精工',
    ]
    const date = (days: number) => businessDate(new Date(Date.now() + days * 86400000))
    const levels = [3, 2, 4, 1, 5, 0, 2, 3, 5, 4, 2, 1, 5, 4, 5, 3, 5, 5, 5, 5, 5, 5, 5, 5]
    for (let i = 0; i < levels.length; i++) {
      const level = levels[i],
        multi = [1, 5, 8, 14, 19].includes(i)
      const lines: Input<'createOrder'>['lines'] = []
      for (let j = 0; j < (multi ? 2 : 1); j++)
        lines.push({
          model: codes[(i + j * 3) % 8],
          category: category(codes[(i + j * 3) % 8]),
          quantity: j ? 2 : [10, 6, 2, 8, 3, 4, 12, 5][i % 8],
          kind: i % 3 === 1 ? '非标' : '标准',
          requirement: i % 3 === 1 ? '按客户确认尺寸制作，核对接口方向。' : '按标准配置生产。',
        })
      const ordered = date(-Math.floor(i * 1.45))
      const order = await createOrder(
        t,
        { ...u, id: actors.assistant },
        {
          code: ordered.slice(2).replaceAll('-', '') + padded(30 - i),
          customer: clients[i % 12],
          ordered,
          due: date(i === 3 ? -1 : 8 - i),
          lines,
          evidence: [],
        },
      )
      for (const [n, item] of lines.entries()) {
        const m = await first(t, sql`select id from order_line where order_id=${order.id} and seq=${n + 1}`)
        const [l] = await readLines(t, m.id)
        const stage = n ? Math.max(level - 1, 0) : level
        if (!stage) continue
        const r = rules.find((r) => r.category === item.category)!
        const ids = r.docs
          .slice(0, stage === 1 ? 1 : stage === 2 || i === 0 ? 2 : 3)
          .map((p) => versions[p + (i > 10 ? 'V1.0' : 'V1.1')])
        await setDocs(t, u, l, ids)
        await log(t, u.id, l.id, '确认研发资料', ids.length + ' 项 · 示例')
        if (stage < 2) continue
        const params: Record<string, string> = {
          滤桶材质: 'PP',
          泵浦系列: item.category === '过滤机' ? 'MP-55' : 'MD-20',
          电机品牌: ['东元', '大同', '西门子'][i % 3],
          泵浦马力: '3 HP',
          入口口径: 'DN50',
          最高耐温: '75 ℃',
          外形尺寸: '900 × 540 × 1350',
          电机功率: '2.2 kW',
          泵浦材质: 'PVDF',
          阀门品牌: '三厘',
          轴封规格: 'φ 25',
          出口口径: 'DN40',
        }
        const values = Object.fromEntries(
          Object.entries(params).filter(([k]) => r.fields.some((f) => f.stage === '制造' && f.name === k)),
        )
        await t.execute(
          sql`insert into actual_configuration values(${l.id},${JSON.stringify(values)}::jsonb)`,
        )
        await log(t, actors.production, l.id, '记录实装', '核对生产参数')
        if (stage < 3) continue
        const result = JSON.stringify({
          current: '4.1/4.2/4.1',
          flow: 18,
          pressure: 1.6,
          passed: true,
          note: '',
        })
        await t.execute(
          sql`update test_batch set result=${result}::jsonb,revision=1,tested_at=now(),tested_by=${actors.production} where line_id=${l.id}`,
        )
        await log(t, actors.production, l.id, '记录测试', 'B01 · 合格')
        if (i === 0) {
          const b = await first(t, sql`insert into test_batch(line_id,seq) values(${l.id},2) returning id`)
          await t.execute(sql`update device set batch_id=${b.id} where line_id=${l.id} and seq>6`)
          await log(t, actors.production, l.id, '拆分测试批次', 'B02 · 4 台待测')
        }
        if (stage < 4) continue
        await t.execute(
          sql`insert into warehouse(line_id,weight,medium,note) values(${l.id},${38 + i},${item.category === '过滤机' ? '10 μm 滤芯 × 6 支' : ''},'演示数据')`,
        )
        await t.execute(
          sql`insert into warehouse_photo(line_id, asset_id) values(${l.id},${await saveFile(t, u, image)})`,
        )
        await t.execute(
          sql`insert into label_event(device_id,actor,action,scanned) select id,${actors.production},'通过',code from device where line_id=${l.id}`,
        )
        await log(t, actors.production, l.id, '完成贴码与入库', '示例附件')
        if (stage === 5) {
          await t.execute(sql`update order_line set archived_at=now(),archived_by=${u.id} where id=${l.id}`)
          await log(t, u.id, l.id, '确认归档', l.model)
        }
        if (i === 16) await approve(t, u, (await readLines(t, l.id))[0], '标准耐腐配置')
      }
    }
  })
}
