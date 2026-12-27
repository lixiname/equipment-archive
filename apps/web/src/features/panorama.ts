import type { Line, Workspace } from '@ea/domain'

export type Unit = Line['devices'][number]
export type Scope = '综合查询' | '客户名称' | '订单编号' | '产品型号' | '设备码'
export type Hit = { line: Line; devices: Unit[]; exact: boolean }
export type OrderHit = { id: string; head: Line; hits: Hit[] }
export type CustomerHit = { name: string; orders: OrderHit[]; quantity: number }

const normalize = (value: string) =>
  value
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s_-]+/g, '')

// 保留订单行作为资料归属。设备码命中时，也能反查准确的型号和订单。
export function searchLines(lines: Line[], keyword: string, scope: Scope) {
  const term = normalize(keyword)
  const accepts = (field: Scope) => scope === '综合查询' || scope === field
  const hits: Hit[] = []
  for (const line of lines) {
    const fields = [
      ...(accepts('客户名称') ? [line.customer] : []),
      ...(accepts('订单编号') ? [line.order] : []),
      ...(accepts('产品型号') ? [line.model] : []),
    ].map(normalize)
    const matched = !term || fields.some((value) => value.includes(term))
    const codes =
      term && accepts('设备码') ? line.devices.filter((d) => normalize(d.code).includes(term)) : []
    if (!matched && !codes.length) continue
    const exactDevice = codes.find((d) => normalize(d.code) === term)
    hits.push({
      line,
      devices: exactDevice ? [exactDevice] : matched ? line.devices : codes,
      exact: !!exactDevice || fields.includes(term),
    })
  }
  return hits.sort((a, b) => Number(b.exact) - Number(a.exact))
}

export function groupHits(hits: Hit[]) {
  const orders = new Map<string, OrderHit>()
  const customers = new Map<string, CustomerHit>()
  for (const hit of hits) {
    const { line } = hit
    const name = line.customer.trim()
    if (!customers.has(name)) customers.set(name, { name, orders: [], quantity: 0 })
    const customer = customers.get(name)!
    if (!orders.has(line.orderId)) {
      const order = { id: line.orderId, head: line, hits: [] }
      orders.set(line.orderId, order)
      customer.orders.push(order)
    }
    orders.get(line.orderId)!.hits.push(hit)
    customer.quantity += line.quantity
  }
  return { orders: [...orders.values()], customers: [...customers.values()] }
}

export function parts(line: Line, rule: Workspace['rules'][number]) {
  const groups = new Map<string, string[]>()
  for (const f of rule.fields) {
    if (f.stage !== '制造' || !f.shared || !f.part) continue
    const values = groups.get(f.part) ?? []
    const value = line.spec[f.name]
    if (value) values.push(value + (f.unit ? ' ' + f.unit : ''))
    groups.set(f.part, values)
  }
  if (rule.warehouse.includes('滤材规格与数量') || line.warehouse.medium) {
    const media = groups.get('滤材与用量') ?? []
    if (line.warehouse.medium) media.push(line.warehouse.medium)
    groups.set('滤材与用量', media)
  }
  return Array.from(groups, ([key, values]) => [key, values.join(' · ')])
}
