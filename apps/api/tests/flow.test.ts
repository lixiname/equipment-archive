import { beforeAll, afterAll, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import request from 'supertest'
import type { INestApplication } from '@nestjs/common'
import type { Line } from '../src/contracts.js'
import '../src/config.js'

const schema = 'ea_test_' + randomBytes(6).toString('hex')
process.env.TEST_SCHEMA = schema
let app: INestApplication
let pool: import('pg').Pool
const agent = () => request.agent(app.getHttpServer()).set('Host', '127.0.0.1')
type Client = ReturnType<typeof agent>
async function account(login: string) {
  const a = agent()
  await a.post('/api/demoLogin').send({ login }).expect(200)
  return a
}
beforeAll(async () => {
  if (process.env.DEMO_MODE !== '1') throw Error('请用独立本地演示库运行测试')
  const database = await import('../src/db/database.js')
  pool = database.pool
  await pool.query('create schema ' + schema)
  await database.migrate()
  await database.migrate()
  await (await import('../src/db/seed.js')).seed()
  app = await (await import('../src/server.js')).createServer()
}, 50000)
afterAll(async () => {
  if (app) await app.close()
  if (pool) {
    await pool.query('drop schema if exists ' + schema + ' cascade')
    await pool.end()
  }
})
const call = (a: Client, key: string, x: object = {}, status = 200) =>
  a
    .post('/api/' + key)
    .send(x)
    .expect(status)
    .then((r) => r.body)
const lines = async (a: Client) => (await call(a, 'workspace')).lines as Line[]
const rev = (l: Line) => ({ lineId: l.id, version: l.version })
it('登录与按用途鉴权，售后不能用销售链接取原件', async () => {
  await call(agent(), 'workspace', {}, 401)
  const sales = await account('sales'),
    service = await account('service')
  const s = (await lines(sales))[0],
    m = (await lines(service))[0]
  expect(s.spec).toEqual(m.spec)
  expect(m.docs).toHaveLength(0)
  const serviceLine = (await lines(service)).find((l) => l.archivedAt && l.category === '过滤机')!
  const salesLine = (await lines(sales)).find((l) => l.id === serviceLine.id)!
  expect(serviceLine.warehouse.medium).toBe('10 μm 滤芯 × 6 支')
  expect(salesLine.warehouse).toEqual(serviceLine.warehouse)
  expect(serviceLine.warehouse).toMatchObject({ weight: null, note: '', photos: [] })
  expect(serviceLine.docs).toHaveLength(0)
  expect(salesLine.docs.map((d) => d.purpose).sort()).toEqual(['说明书', '尺寸图'].sort())
  expect(salesLine.docs.every((d) => d.visibility === '销售可查')).toBe(true)
  const url = '/api/files/' + s.docs[0].files[0].id
  await sales.get(url).expect(200)
  await service.get(url).expect(403)
  await call(sales, 'archive', rev(s), 403)
  await call(service, 'users', {}, 403)
})
it('分批、测试、贴码、入库、归档、解锁、并发和跨行隔离', async () => {
  const tech = await account('engineer'),
    worker = await account('production'),
    assistant = await account('assistant')
  const item = { model: 'MSK-P581', quantity: 10, category: '过滤机', kind: '标准', requirement: '' }
  const order = {
    code: 'SO-TEST001',
    customer: '测试客户',
    ordered: '2026-01-03',
    due: '2026-01-04',
    evidence: [],
    lines: [item, { ...item, model: 'FT-3200' }],
  }
  await call(assistant, 'createOrder', { ...order, lines: [item, item] }, 400)
  const { id } = await call(assistant, 'createOrder', order)
  const list = await lines(tech)
  let l = list.find((l) => l.orderId === id)!
  const other = list.find((x) => x.orderId === id && x.id !== l.id)!
  const read = async () => {
    l = (await lines(tech)).find((v) => v.id === l.id)!
  }
  const post = async (a: Client, key: string, fields = {}, status = 200) => {
    await call(a, key, { ...rev(l), ...fields }, status)
    if (status === 200) await read()
  }
  expect(l.devices).toHaveLength(10)
  expect(l.total).toBe(16)
  const result = { current: '3/4/5', flow: 7, pressure: 2, passed: true, note: '' }
  const b = l.batches[0].id
  await post(worker, 'test', { batchId: b, result }, 400)
  await post(worker, 'split', { batchId: b, devices: l.devices.slice(6).map((d) => d.id) })
  const source = list.find((v) => v.model === l.model && v.archivedAt)!
  const old = rev(l)
  await post(worker, 'build', { spec: source.spec })
  await call(worker, 'build', { ...old, spec: {} }, 409)
  await post(worker, 'test', { batchId: b, result })
  const last = l.devices[9],
    first = l.devices[0]
  const label = { deviceId: first.id, scanned: first.code, secure: true, legible: true, reason: '' }
  await post(worker, 'label', { ...label, scanned: 'INCORRECT', reason: '贴错' })
  expect(l.devices[0].check).toBe('失败')
  await post(worker, 'label', label)
  await post(worker, 'label', { ...label, deviceId: last.id, scanned: last.code }, 400)
  await post(worker, 'test', { batchId: last.batchId, result: { ...result, passed: false } })
  await post(worker, 'print', { devices: [last.id] }, 400)
  await post(worker, 'test', { batchId: last.batchId, result })
  expect(l.batches[1].revision).toBe(2)
  const file = {
    name: 'test.png',
    mime: 'image/png',
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lpQAAAAASUVORK5CYII=',
  }
  const receipt = {
    weight: 9,
    medium: '初效 1 支',
    note: '',
    keep: [],
    images: [file],
  }
  await post(worker, 'warehouse', { ...receipt, images: [{ ...file, deviceId: last.id }] }, 400)
  await post(worker, 'warehouse', receipt)
  const readReceipt = async () => (await lines(worker)).find((v) => v.id === l.id)!.warehouse
  const saved = await readReceipt()
  expect(saved.photos).toHaveLength(1)
  expect(saved.photos[0]).not.toHaveProperty('deviceId')
  await call(worker, 'warehouse', { ...rev(other), ...receipt, keep: [saved.photos[0].id] }, 400)
  // 替换时第二张图片损坏，原记录、原图和版本号应一并保留。
  await post(
    worker,
    'warehouse',
    {
      ...receipt,
      weight: 99,
      images: [file, { ...file, data: 'YWJj' }],
    },
    400,
  )
  expect(await readReceipt()).toEqual(saved)
  await post(assistant, 'quantity', { cancel: [last.id], add: 0, reason: '减量' })
  expect(await readReceipt()).toEqual(saved)
  expect(l.progress.find((p) => p.name === '入库')?.missing).toEqual([])
  await post(tech, 'archive', {}, 400)
  const documents = source.docs.map((d) => d.id)
  await post(tech, 'docs', { documents })
  expect(l.done, JSON.stringify(l.progress)).toBe(16)
  expect(l.origin).toBeNull()
  expect(l.archivedAt).toBeNull()
  await post(worker, 'archive', {}, 403)
  const reqs = await Promise.all([
    tech.post('/api/archive').send(rev(l)),
    tech.post('/api/docs').send({ ...rev(l), documents }),
  ])
  expect(reqs.map((r) => r.status).sort()).toEqual([200, 409])
  await read()
  if (!l.archivedAt) await post(tech, 'archive')
  await post(worker, 'build', { spec: source.spec }, 409)
  await call(
    assistant,
    'amend',
    {
      ...rev(other),
      kind: '标准',
      requirement: '仅本行修改',
      shared: { customer: '不应写入', due: null, siblings: [rev(l), rev(other)] },
    },
    400,
  )
  await call(assistant, 'amend', { ...rev(other), kind: '标准', requirement: '仅本行修改' })
  const next = (await lines(assistant)).find((v) => v.id === other.id)!
  expect(next.requirement).toBe('仅本行修改')
  expect(next.customer).toBe(order.customer)
  await post(worker, 'unlock', { reason: '' }, 403)
  await call(worker, 'build', { ...rev(next), spec: source.spec })
  await post(tech, 'unlock', { reason: '改错' })
  await post(tech, 'build', { spec: source.spec }, 403)
  await post(worker, 'build', { spec: { ...source.spec, 电机品牌: '更正后' } })
  expect(l.archivedAt).toBeNull()
  await post(tech, 'archive')
  expect(l.archivedAt).toBeTruthy()
  expect(
    (await call(tech, 'history', { lineId: l.id })).filter((h: any) => h.action === '确认归档'),
  ).toHaveLength(2)
}, 45000)
it('增减量不复用设备码，批准基线独立于真实记录', async () => {
  const a = await account('demo')
  const item = { model: 'MSK-P581', quantity: 2, category: '过滤机', kind: '标准', requirement: '' }
  const order = {
    code: 'SO-TEST002',
    customer: '测试客户',
    ordered: '2026-01-05',
    due: null,
    evidence: [],
    lines: [item],
  }
  const { id } = await call(a, 'createOrder', order)
  const snap = await call(a, 'workspace')
  const read = async () => (await lines(a)).find((l) => l.orderId === id)!
  let l = await read()
  await call(a, 'useBaseline', { ...rev(l), baselineId: snap.baselines[0].id })
  l = await read()
  expect(l.origin).toBe(snap.baselines[0].id)
  expect(l.spec).toEqual({})
  expect(l.docs.length).toBeGreaterThan(0)
  await call(a, 'quantity', { ...rev(l), cancel: [l.devices[1].id], add: 0, reason: '减量' })
  l = await read()
  await call(a, 'quantity', { ...rev(l), cancel: [], add: 1, reason: '增订' })
  l = await read()
  expect(l.devices[1].voided).toBe(true)
  expect(l.devices[2].code).toMatch(/003$/)
})
it('新型号关联已发布图版，不复制文件，也不回写来源行', async () => {
  const a = await account('demo')
  const item = { model: 'TESTMODEL', quantity: 1, category: '过滤机', kind: '标准', requirement: '' }
  const { id } = await call(a, 'createOrder', {
    code: 'TEST003',
    customer: '复用测试',
    ordered: '2026-03-01',
    due: null,
    evidence: [],
    lines: [item],
  })
  const snap = await call(a, 'workspace')
  const l = snap.lines.find((l: Line) => l.orderId === id)
  const doc = snap.catalog[0]
  await call(a, 'docs', { ...rev(l), documents: [doc.id] }, 400)
  await call(a, 'recommend', { versionId: doc.id, models: [item.model] })
  await call(a, 'docs', { ...rev(l), documents: [doc.id] })
  const updated = (await lines(a)).find((v) => v.id === l.id)!
  expect(updated.docs[0].files).toEqual(doc.files)
  expect(updated.origin).toBeNull()
  await call(a, 'amend', {
    ...rev(updated),
    kind: '非标',
    requirement: '更正',
    shared: { customer: '变更客户', due: '2026-05-01', siblings: [rev(updated)] },
  })
  const after = (await lines(a)).find((v) => v.id === l.id)!
  expect(after.customer).toBe('变更客户')
  expect(after.kind).toBe('非标')
})
it('真实密码登录、授权变更和会话失效', async () => {
  const a = await account('admin'),
    normal = agent()
  const item = {
    id: null,
    version: 0,
    name: '权限测试',
    login: 'qa_person',
    roles: ['engineer'],
    password: randomBytes(12).toString('hex'),
    enabled: true,
  }
  await call(a, 'saveUser', item)
  await call(normal, 'login', { login: item.login, password: item.password })
  const line = (await lines(normal))[0]
  await call(normal, 'archive', rev(line), 403)
  const me = (await call(a, 'users')).find((u: any) => u.login === item.login)
  await call(a, 'saveUser', { ...item, id: me.id, version: me.version, enabled: false, password: '' })
  await call(normal, 'workspace', {}, 401)
  await call(normal, 'login', { login: item.login, password: item.password }, 401)
})
it('三类同单按受理版次填报。智能过滤机升版不改变旧单、其他类别和查询授权', async () => {
  const admin = await account('admin'),
    tech = await account('engineer'),
    worker = await account('production'),
    assistant = await account('assistant'),
    service = await account('service')
  const order = (code: string) => ({
    code,
    customer: '类别验证',
    ordered: '2026-03-02',
    due: null,
    evidence: [],
    lines: ['过滤机', '智能过滤机', '泵浦'].map((category, i) => ({
      category,
      model: 'VERSION-' + i,
      kind: '标准',
      quantity: 1,
      requirement: '',
    })),
  })
  const old = await call(assistant, 'createOrder', order('RULE01'))
  const snapshot: import('../src/contracts.js').Output<'workspace'> = await call(tech, 'workspace')
  expect(snapshot.rules.map((r) => r.category)).toEqual(['过滤机', '智能过滤机', '泵浦'])
  const { category, revision, fields } = snapshot.rules[1]
  const field = {
    name: '验证属性',
    stage: '制造',
    kind: '单选',
    options: ['甲', '乙'],
    unit: '',
    required: true,
    shared: true,
    prefill: false,
    part: '验证配件',
  }
  const testField = {
    ...field,
    name: '验证读数',
    kind: '数值',
    stage: '测试',
    options: [],
    shared: false,
    unit: 'V',
    part: '',
  }
  const warehouseField = { ...testField, stage: '入库', name: '验证数量', unit: '件' }
  const next = {
    category,
    revision,
    fields: [...fields, field, testField, warehouseField],
    docs: [],
    warehouse: [],
  }
  await call(service, 'publishRule', next, 403)
  await call(worker, 'publishRule', next, 403)
  await call(tech, 'publishRule', { ...next, fields: [...fields, fields[0]] }, 400)
  await call(tech, 'publishRule', { ...next, fields: [{ ...fields[0], unit: 'cm' }] }, 400)
  await call(tech, 'publishRule', next)
  await call(admin, 'publishRule', next, 409)
  const newOrder = await call(assistant, 'createOrder', order('RULE02'))
  const bad = order('RULE03')
  bad.lines[1].category = '过滤机'
  await call(assistant, 'createOrder', bad, 400)
  const all = await lines(worker)
  const prior = all.filter((l) => l.orderId === old.id),
    current = all.filter((l) => l.orderId === newOrder.id)
  expect(prior.map((l) => l.rule)).toEqual([1, 1, 1])
  expect(current.map((l) => l.rule)).toEqual([1, 2, 1])
  expect(prior[1].progress).toEqual(prior[0].progress)
  expect(current[0].progress).toEqual(prior[0].progress)
  expect(current[2].progress).toEqual(prior[2].progress)
  expect(current[2].progress[0].missing).toContain('曲线图')
  expect(current[1].progress[0].missing).toEqual([])
  expect(current[1].progress[1].missing).toContain('验证属性')
  const l = current[1],
    read = async () => (await lines(tech)).find((x) => x.id === l.id)!
  const spec = Object.fromEntries(fields.filter((f) => f.required).map((f) => [f.name, '已填写']))
  await call(worker, 'build', { ...rev(prior[1]), spec: { ...spec, 验证属性: '甲' } }, 400)
  await call(worker, 'build', { ...rev(prior[1]), spec })
  await call(worker, 'build', { ...rev(l), spec: { ...spec, 验证属性: '丙' } }, 400)
  await call(worker, 'build', { ...rev(l), spec: { ...spec, 验证属性: '甲', 备注: '内部说明' } })
  await call(tech, 'baseline', { ...rev(await read()), name: '验证不可预填项' })
  const saved = (await call(tech, 'workspace')).baselines.find(
    (b: { model: string }) => b.model === l.model,
  )
  expect(saved.spec).toEqual(spec)
  const result = { current: '2', flow: 1, pressure: 2, passed: true, note: '' }
  const batch = { ...rev(await read()), batchId: l.batches[0].id }
  await call(worker, 'test', { ...batch, result }, 400)
  await call(worker, 'test', { ...batch, result: { ...result, extras: { 验证读数: '非数值' } } }, 400)
  await call(worker, 'test', { ...batch, result: { ...result, extras: { 验证读数: '0' } } })
  expect((await read()).progress[3].missing).toEqual(['验证数量'])
  await call(tech, 'archive', rev(await read()), 400)
  await call(worker, 'warehouse', {
    ...rev(await read()),
    weight: null,
    medium: '',
    note: '',
    images: [],
    keep: [],
    extras: { 验证数量: '12' },
  })
  await call(tech, 'archive', rev(await read()))
  const visible = (await lines(service)).find((x) => x.id === l.id)!
  expect(visible.spec.验证属性).toBe('甲')
  expect(visible.spec.备注).toBeUndefined()
  expect(visible.warehouse.extras).toEqual({})
  expect(visible.batches[0].result?.extras).toBeUndefined()
  await call(admin, 'publishRule', { ...next, category: '新增测试类别', revision: 0 })
  const more = order('RULE04')
  more.lines = [{ ...more.lines[0], category: '新增测试类别', model: 'TEST-NEW' }]
  const created = await call(assistant, 'createOrder', more)
  expect((await lines(assistant)).find((l) => l.orderId === created.id)?.rule).toBe(1)
})
