import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import type { Line, Rule, User } from '../contracts.js'

export function check(ok: unknown, error: string): asserts ok {
  if (!ok) throw new BadRequestException(error)
}
export function allow(ok: unknown): asserts ok {
  if (!ok) throw new ForbiddenException('当前账号无此权限')
}
export function conflict(message = '记录已变化，请刷新后重试'): never {
  throw new ConflictException(message)
}
export function validateValues(
  rule: Rule,
  stage: Rule['fields'][number]['stage'],
  data: Record<string, string>,
) {
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(data)) {
    const field = rule.fields.find((f) => f.stage === stage && f.name === key)
    check(field, '存在不适用的参数 ' + key)
    if (!value) continue
    if (field.kind === '数值')
      check(
        /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && Number.isFinite(Number(value)),
        key + ' 请填写数值',
      )
    if (field.kind === '单选') check(field.options.includes(value), key + ' 请从已定义的选项中选择')
    values[key] = value
  }
  return values
}
export function businessDate(d = new Date()) {
  return new Date(d.valueOf() + 8 * 3600000).toISOString().slice(0, 10)
}
export function summarize(line: Line, r: Rule, today = businessDate()) {
  const devices = line.devices.filter((d) => !d.voided)
  const active = line.batches.filter((b) => devices.some((d) => d.batchId === b.id))
  const required = (stage: string) =>
    r.fields.filter((f) => f.stage === stage && f.required).map((f) => f.name)
  const wh = line.warehouse
  const metrics = ['运行电流', '运行流量', '运行最高压力']
  const rows: [string, string[], (key: string) => boolean][] = [
    ['研发', r.docs, (k) => line.docs.some((d) => d.purpose === k)],
    ['制造', required('制造'), (k) => !!line.spec[k]?.trim()],
    [
      '测试',
      [...metrics, ...required('测试')],
      (k) =>
        active.length > 0 &&
        active.every((b) => !!b.result && (metrics.includes(k) || !!b.result.extras?.[k])),
    ],
    [
      '入库',
      [...r.warehouse, ...required('入库')],
      (k) =>
        k === '裸机净重'
          ? !!wh.weight
          : k === '产品视图'
            ? wh.photos.some((p) => !p.deviceId || devices.some((d) => d.id === p.deviceId))
            : k === '滤材规格与数量'
              ? !!wh.medium.trim()
              : !!wh.extras[k],
    ],
  ]
  line.quantity = devices.length
  line.progress = rows.map(([name, keys, valid]) => ({
    name,
    missing: keys.filter((k) => !valid(k)),
    total: keys.length,
  }))
  line.total = line.progress.reduce((sum, p) => sum + p.total, 0)
  line.done = line.total - line.progress.reduce((sum, p) => sum + p.missing.length, 0)
  line.late = !!(line.quantity && line.due && line.due < today && line.total > line.done)
  return Object.assign(line, { policy: r })
}
export const isStaff = (u: User) =>
  u.caps.some((c) => ['orders', 'tech', 'build', 'archive', 'unlock', 'report'].includes(c))
export function restrict(line: Line & { policy: Rule }, user: User) {
  const staff = isStaff(user)
  if (!staff) {
    line.evidence = []
    line.requirement = ''
    line.origin = null
    // 售后可按设备查滤材规格和用量，入库实拍、净重及内部备注仍受限。
    line.warehouse = {
      weight: null,
      extras: {},
      medium: user.caps.includes('trace') ? line.warehouse.medium : '',
      note: '',
      photos: [],
    }
    line.spec = Object.fromEntries(
      Object.entries(line.spec).filter(([k]) =>
        line.policy.fields.some((f) => f.stage === '制造' && f.shared && f.name === k),
      ),
    )
    line.archivedBy = null
    for (const b of line.batches)
      if (b.result) {
        b.result.note = ''
        delete b.result.extras
      }
  }
  if (!user.caps.includes('tech'))
    line.docs = line.docs.filter((d) => user.caps.includes('salesDocs') && d.visibility === '销售可查')
  if (!user.caps.includes('orders')) line.evidence = []
  if (!user.caps.includes('build')) line.warehouse.photos = []
  return line
}
