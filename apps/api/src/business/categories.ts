import { first, rows, sql, log, type Conn } from '../db/database.js'
import type { Input, User, Rule } from '../contracts.js'
import { check, conflict } from './rules.js'

export async function readRules(c: Conn) {
  return rows<Rule>(
    c,
    sql`select r.category,r.revision,r.documents docs,r.warehouse_fields warehouse,
    (r.revision=p.current_rule) as current,coalesce(u.name,'系统初始配置') author,
    to_char(r.created_at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI') as date,
    (select jsonb_agg(jsonb_build_object('name',a.name,'kind',d.kind,'unit',d.unit,'options',d.options,
      'stage',a.stage,'required',a.required,'prefill',a.prefill,'shared',a.shared,'part',a.part) order by a.position)
     from category_attribute a join attribute_definition d on d.name=a.name
     where a.category=r.category and a.revision=r.revision) fields
    from category_rule r join product_category p on p.name=r.category
    left join app_user u on u.id=r.actor order by p.position,r.revision desc`,
  )
}

const reserved = [
  '运行电流',
  '运行流量',
  '运行最高压力',
  '测试结论',
  '测试备注',
  '裸机净重',
  '滤材规格与数量',
  '产品视图',
  '入库备注',
]
export async function publishRule(c: Conn, u: User, x: Input<'publishRule'>) {
  const { category, revision, fields, warehouse, docs } = x
  check(!['普通机', '过滤泵'].includes(category), '旧类别已经更名，请使用过滤机或泵浦')
  check(
    fields.some((f) => f.stage === '制造' && f.required),
    '请至少保留一个制造必填项',
  )
  check(
    new Set(docs).size === docs.length && new Set(warehouse).size === warehouse.length,
    '请勿重复选择必填项',
  )
  check(new Set(fields.map((f) => f.stage + '-' + f.name)).size === fields.length, '同一环节的属性不能重复')
  const next = revision + 1
  if (!revision) {
    await c.execute(sql`insert into product_category(name,current_rule) values(${category},1)`)
  } else {
    const categoryRow = await first(
      c,
      sql`select current_rule from product_category where name=${category} for update`,
    )
    if (categoryRow?.current_rule !== revision) conflict('类别版本已变化，请刷新后再发布')
  }
  await c.execute(sql`insert into category_rule(category,revision,documents,warehouse_fields,actor)
    values(${category},${next},${JSON.stringify(docs)}::jsonb,${JSON.stringify(warehouse)}::jsonb,${u.id})`)
  for (const [i, f] of fields.entries()) {
    check(!(f.name in Object.prototype) && !reserved.includes(f.name), '该名称与系统字段冲突 ' + f.name)
    check(f.stage === '制造' || (!f.prefill && !f.shared), '测试和入库扩展项仅限内部填报，不能预填')
    check((f.shared || !f.part) && (f.name !== '备注' || !f.shared), '内部项不能进入查件清单')
    check(
      (f.kind === '单选') === f.options.length > 0 && new Set(f.options).size === f.options.length,
      '请核对单选项 ' + f.name,
    )
    const options = JSON.stringify(f.options)
    await c.execute(sql`insert into attribute_definition(name,kind,unit,options)
      values(${f.name},${f.kind},${f.unit},${options}::jsonb) on conflict(name) do nothing`)
    const definition = await first(
      c,
      sql`select name from attribute_definition where name=${f.name}
      and kind=${f.kind} and unit=${f.unit} and options=${options}::jsonb`,
    )
    check(definition, f.name + ' 的类型、单位或选项与已有属性不一致，请使用不同名称')
    await c.execute(sql`insert into category_attribute(category,revision,stage,position,name,required,prefill,shared,part)
      values(${category},${next},${f.stage},${i + 1},${f.name},${f.required},${f.prefill},${f.shared},${f.part})`)
  }
  if (revision) {
    await c.execute(sql`update product_category set current_rule=${next} where name=${category}`)
    await c.execute(sql`update model set rule=${next} where category=${category}`)
  }
  await log(c, u.id, null, '发布类别规则', category + ' V' + next)
  return { ok: true }
}
