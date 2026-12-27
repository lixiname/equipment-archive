import type { operations } from '@ea/contracts'
export type Command = Exclude<keyof operations, 'readFile'>
export type RequestOf<K extends Command> = operations[K]['requestBody']['content']['application/json']
export type ResponseOf<K extends Command> = operations[K]['responses'][200]['content']['application/json']
export type Workspace = ResponseOf<'workspace'>
export type Line = Workspace['lines'][number]
export type Session = ResponseOf<'session'>
export type User = ResponseOf<'login'>
export type Cap = User['caps'][number]
export type Role = User['roles'][number]
export type Attachment = RequestOf<'publish'>['files'][number]
export type Person = ResponseOf<'users'>[number]
export class ServiceError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function api<K extends Command>(key: K, body: RequestOf<K>): Promise<ResponseOf<K>> {
  const res = await fetch('/api/' + key, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok)
    throw new ServiceError(res.status, (await res.json().catch(() => null))?.message || '请求失败，请重试')
  if (!res.headers.get('content-type')?.includes('application/json')) throw new Error('接口响应异常')
  return res.json()
}
export const fileUrl = (id: string) => '/api/files/' + encodeURIComponent(id)
export const roles: Record<Role, string> = {
  assistant: '业助',
  engineer: '技术',
  production: '生产',
  sales: '销售查询',
  service: '售后查询',
  manager: '管理',
  admin: '系统管理员',
  archive: '研发归档',
}
export const pad = (n: number) => ('' + n).padStart(2, '0')
export const lineKey = (l: Line) => ({ lineId: l.id, version: l.version })
export const pending = (l: Line) => l.quantity > 0 && l.done < l.total
export const gaps = (l: Line) =>
  l.progress.filter((p) => p.missing.length).map((p) => p.name + ' · ' + p.missing.join('、'))
export function aggregate(lines: Line[]) {
  const groups = new Map<string, Line[]>()
  for (const line of lines) {
    if (!groups.has(line.orderId)) groups.set(line.orderId, [])
    groups.get(line.orderId)!.push(line)
  }
  return [...groups.values()].map((all) => {
    const live = all.filter((l) => l.quantity)
    const sum = (f: 'total' | 'done' | 'quantity') => live.reduce((s, l) => s + l[f], 0)
    const archived = live.filter((l) => l.archivedAt).length
    const state = !live.length
      ? '已撤销'
      : archived === live.length
        ? '已归档'
        : sum('done') === sum('total')
          ? '已齐备'
          : '待补充'
    return {
      head: live[0] || all[0],
      lines: live.length ? live : all,
      state,
      archived,
      done: sum('done'),
      total: sum('total'),
      quantity: sum('quantity'),
      late: live.some((l) => l.late),
    }
  })
}
