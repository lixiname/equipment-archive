import { z } from 'zod'

const id = z.uuid(),
  str = z.string(),
  text = str.trim().min(1).max(120),
  note = str.trim().max(800)
const count = z.int().min(1).max(500),
  num = z.number().finite().min(0).max(9999999)
const category = str.trim().min(1).max(30),
  kind = z.enum(['标准', '非标'])
const role = z.enum([
  'assistant',
  'engineer',
  'production',
  'sales',
  'service',
  'manager',
  'admin',
  'archive',
])
const capability = z.enum([
  'orders',
  'tech',
  'build',
  'trace',
  'salesDocs',
  'report',
  'admin',
  'archive',
  'unlock',
])
const user = z.object({ id, login: str, name: str, roles: role.array(), caps: capability.array() })
const session = z.object({
  user: user.nullable(),
  demo: z.boolean(),
  profiles: z.array(z.object({ login: str, name: str, roles: role.array() })),
})
const ok = z.object({ ok: z.boolean() })
const file = z.object({ id, name: str, mime: str })
const upload = z.strictObject({
  name: text,
  data: z.string().min(4).max(11200000),
  mime: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
})
const purpose = z.enum([
  '说明书',
  '尺寸图',
  '加工图',
  '曲线图',
  '安装示意图',
  '爆炸图',
  '警告图',
  '装配图',
  '设计原图',
])
const docInput = z.strictObject({
  name: text,
  edition: text,
  purpose,
  visibility: z.enum(['内部', '销售可查']),
})
const doc = docInput.extend({ id, files: file.array() })
const version = doc.extend({ models: str.array(), uses: z.int(), date: str })
const spec = z.record(z.string().max(30), z.string().trim().max(180))
const measurement = z.strictObject({
  current: text,
  flow: num,
  pressure: num,
  extras: spec.optional(),
  passed: z.boolean(),
  note,
})
const batch = z.object({
  id,
  seq: z.int(),
  revision: z.int(),
  result: measurement.nullable(),
  testedAt: str.nullable(),
})
const device = z.object({
  id,
  seq: z.int(),
  code: str,
  batchId: id,
  voided: z.boolean(),
  prints: z.int(),
  check: z.enum(['通过', '失败']).nullable(),
})
const photo = file.extend({ deviceId: id.nullable() })
const warehouse = z.object({
  weight: num.nullable(),
  medium: note,
  extras: spec,
  note,
  photos: photo.array(),
})
const baseline = z.object({ id, name: str, rev: z.int(), model: str, source: str, docs: doc.array(), spec })
const progress = z.object({ name: str, total: z.int(), missing: str.array() })
const model = z.object({ id, code: str, category })
const line = z.object({
  id,
  version: z.int(),
  orderId: id,
  order: str,
  customer: str,
  ordered: str,
  due: str.nullable(),
  seq: z.int(),
  kind,
  requirement: str,
  model: str,
  category,
  rule: z.int(),
  archivedAt: str.nullable(),
  archivedBy: str.nullable(),
  updatedAt: str,
  origin: id.nullable(),
  spec,
  docs: doc.array(),
  batches: batch.array(),
  devices: device.array(),
  warehouse,
  progress: progress.array(),
  done: z.int(),
  total: z.int(),
  late: z.boolean(),
  evidence: file.array(),
  quantity: z.int(),
})
const field = z.strictObject({
  name: str.trim().min(1).max(30),
  stage: z.enum(['制造', '测试', '入库']),
  kind: z.enum(['文本', '数值', '单选']),
  unit: str.trim().max(15),
  options: z.array(str.trim().min(1).max(80)).max(80),
  required: z.boolean(),
  prefill: z.boolean(),
  shared: z.boolean(),
  part: str.trim().max(24),
})
const publishRule = z.strictObject({
  category,
  revision: z.int().nonnegative(),
  docs: purpose.array().max(9),
  fields: field.array().min(1).max(120),
  warehouse: z.array(z.enum(['裸机净重', '滤材规格与数量', '产品视图'])).max(3),
})
const rule = publishRule.extend({ current: z.boolean(), date: str, author: str })
const workspace = z.object({
  lines: line.array(),
  catalog: version.array(),
  baselines: baseline.array(),
  models: model.array(),
  rules: rule.array(),
  today: str,
})
const change = z.strictObject({ lineId: id, version: z.int().positive() })
const ids = id.array().min(1).max(500)
const orderLine = z.strictObject({ model: text, category, kind, quantity: count, requirement: note })
const credentials = z.strictObject({
  login: z.string().regex(/^[a-zA-Z0-9_.-]{2,40}$/),
  password: z.string().max(128),
})
const person = z.object({
  id,
  name: str,
  login: str,
  enabled: z.boolean(),
  version: z.int(),
  roles: role.array(),
  demo: z.boolean(),
})
const cmd = <I extends z.ZodType, O extends z.ZodType>(
  input: I,
  output: O,
  access: z.infer<typeof capability>[] | 'public' | 'session',
) => ({ input, output, access })
const empty = z.strictObject({})
export const api = {
  session: cmd(empty, session, 'public'),
  login: cmd(credentials, user, 'public'),
  demoLogin: cmd(z.strictObject({ login: text }), user, 'public'),
  logout: cmd(empty, ok, 'public'),
  workspace: cmd(empty, workspace, 'session'),
  publishRule: cmd(publishRule, ok, ['tech', 'admin']),
  history: cmd(
    z.strictObject({ lineId: id }),
    z.array(z.object({ action: str, actor: str, description: str, time: str })),
    ['build', 'tech', 'orders', 'report', 'archive'],
  ),
  createOrder: cmd(
    z.strictObject({
      code: z
        .string()
        .trim()
        .regex(/^(SO-)?[A-Za-z0-9][A-Za-z0-9_-]{1,36}$/i),
      customer: text,
      ordered: z.iso.date(),
      due: z.iso.date().nullable(),
      lines: orderLine.array().min(1).max(40),
      evidence: upload.array().max(3),
    }),
    z.object({ id }),
    ['orders'],
  ),
  amend: cmd(
    change.extend({
      kind,
      requirement: note,
      shared: z
        .strictObject({
          customer: text,
          due: z.iso.date().nullable(),
          siblings: change.array().min(1).max(40),
        })
        .optional(),
    }),
    ok,
    ['orders'],
  ),
  quantity: cmd(
    change.extend({ add: z.int().min(0).max(500), cancel: id.array().max(500), reason: text }),
    ok,
    ['orders'],
  ),
  publish: cmd(
    docInput.extend({ files: upload.array().min(1).max(12), models: text.array().min(1).max(80) }),
    z.object({ id }),
    ['tech'],
  ),
  recommend: cmd(z.strictObject({ versionId: id, models: text.array().min(1).max(80) }), ok, ['tech']),
  docs: cmd(change.extend({ documents: id.array().max(12) }), ok, ['tech']),
  baseline: cmd(change.extend({ name: text }), ok, ['tech']),
  useBaseline: cmd(change.extend({ baselineId: id }), ok, ['tech']),
  build: cmd(change.extend({ spec }), ok, ['build']),
  split: cmd(change.extend({ batchId: id, devices: ids }), ok, ['build']),
  test: cmd(change.extend({ batchId: id, result: measurement }), ok, ['build']),
  print: cmd(change.extend({ devices: ids }), ok, ['build']),
  label: cmd(
    change.extend({ deviceId: id, scanned: text, secure: z.boolean(), legible: z.boolean(), reason: note }),
    ok,
    ['build'],
  ),
  warehouse: cmd(
    change.extend({
      weight: num.positive().nullable(),
      medium: note,
      extras: spec.optional(),
      note,
      keep: id.array().max(30),
      images: z.array(z.strictObject({ file: upload, deviceId: id.nullable() })).max(12),
    }),
    ok,
    ['build'],
  ),
  archive: cmd(change, ok, ['archive']),
  unlock: cmd(change.extend({ reason: note }), ok, ['unlock']),
  users: cmd(empty, person.array(), ['admin']),
  saveUser: cmd(
    credentials.extend({
      id: id.nullable(),
      version: z.int(),
      name: text,
      roles: role.array().min(1),
      enabled: z.boolean(),
    }),
    ok,
    ['admin'],
  ),
}
export type Key = keyof typeof api
export type Input<K extends Key> = z.infer<(typeof api)[K]['input']>
export type Output<K extends Key> = z.infer<(typeof api)[K]['output']>
export type Line = z.infer<typeof line>
export type User = z.infer<typeof user>
export type Rule = z.infer<typeof rule>
export type Doc = z.infer<typeof doc>
export type Upload = z.infer<typeof upload>
export type Mutation = Exclude<
  Key,
  | 'session'
  | 'login'
  | 'logout'
  | 'demoLogin'
  | 'workspace'
  | 'history'
  | 'createOrder'
  | 'publishRule'
  | 'publish'
  | 'recommend'
  | 'users'
  | 'saveUser'
>
