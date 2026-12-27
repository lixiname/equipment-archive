import { sql, rows, type Conn } from '../db/database.js'
import { type Line, type User, type Output } from '../contracts.js'
import { readRules } from './categories.js'
import { summarize, restrict, businessDate, isStaff } from './rules.js'

const file = sql`jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime)`
const doc = sql`jsonb_build_object('id',v.id,'name',d.name,'purpose',d.purpose,'edition',v.edition,'visibility',v.visibility,'files',
 (select jsonb_agg(${file} order by f.position) from document_file f join asset a on a.id=f.asset_id where f.version_id=v.id))`

// 所有写命令和读取页面复用同一行投影，权限裁剪在完整度计算之后。
export async function readLines(c: Conn, id?: string, policies?: Awaited<ReturnType<typeof readRules>>) {
  const items = await rows<Line>(
    c,
    sql`select l.id,l.version,l.seq,l.kind,l.requirement,l.order_id as "orderId",
 o.code as "order",o.customer,o.ordered::text,l.source_baseline_version_id as origin,o.due::text,
 m.code model,l.category,l.rule, to_char(l.archived_at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI') as "archivedAt",
 u.name as "archivedBy", to_char(l.updated_at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI') as "updatedAt",
 coalesce(ac.values_json,'{}') spec,
 coalesce((select jsonb_agg(${file}) from order_evidence e join asset a on a.id=e.asset_id where e.order_id=o.id),'[]') evidence,
 coalesce((select jsonb_agg(${doc} order by d.purpose) from line_document r join document_version v on v.id=r.version_id join document d on d.id=v.doc_id
    where r.line_id=l.id and removed_at is null),'[]') docs,
 jsonb_build_object('extras',coalesce(w.extras,'{}'),'weight',w.weight,'medium',coalesce(w.medium,''),'note',coalesce(w.note,''),'photos',
    coalesce((select jsonb_agg(${file}||jsonb_build_object('deviceId',p.device_id)) from warehouse_photo p join asset a on a.id=p.asset_id where p.line_id=l.id),'[]')) warehouse,
 coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'seq',b.seq,'result',b.result,'revision',b.revision,'testedAt',
    to_char(b.tested_at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI')) order by b.seq) from test_batch b where b.line_id=l.id),'[]') batches,
 coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'code',e.code,'seq',e.seq,'batchId',e.batch_id,'voided',e.voided_at is not null,
   'prints',(select count(*) from label_event where device_id=e.id and action='打印'),
   'check',(select action from label_event where device_id=e.id and action<>'打印' order by id desc limit 1)) order by e.seq)
   from device e where e.line_id=l.id),'[]') devices
 from order_line l join sales_order o on l.order_id=o.id join model m on m.id=l.model_id
 left join actual_configuration ac on ac.line_id=l.id left join warehouse w on w.line_id=l.id left join app_user u on u.id=l.archived_by
 ${id ? sql`where l.id=${id}` : sql.empty()} order by o.ordered desc,o.created_at desc,o.code desc,l.seq`,
  )
  const date = businessDate()
  const rules = policies ?? (await readRules(c))
  return items.map((l) => {
    const rule = rules.find((r) => r.category === l.category && r.revision === l.rule)
    if (!rule) throw Error('订单行缺少对应的类别版次')
    return summarize(l, rule, date)
  })
}
export async function workspace(c: Conn, u: User): Promise<Output<'workspace'>> {
  const staff = isStaff(u)
  const versions = await readRules(c)
  const lines =
    staff || u.caps.includes('trace')
      ? (await readLines(c, undefined, versions)).map((l) => restrict(l, u))
      : []
  const models = staff
    ? await rows<Output<'workspace'>['models'][number]>(
        c,
        sql`select id,code,category from model order by code`,
      )
    : []
  const catalog = u.caps.includes('tech')
    ? await rows<any>(
        c,
        sql`select (${doc}||jsonb_build_object(
  'models',array(select m.code from model_document md join model m on m.id=md.model_id where md.version_id=v.id order by m.code),
  'uses',(select count(*) from line_document where version_id=v.id and removed_at is null),
  'date',to_char(v.created_at at time zone 'Asia/Shanghai','YYYY-MM-DD'))) item
  from document_version v join document d on d.id=v.doc_id order by v.created_at desc,d.name`,
      )
    : []
  const baselines =
    u.caps.includes('tech') || u.caps.includes('build')
      ? await rows<any>(
          c,
          sql`select bv.id,b.name,bv.revision rev,m.code model,o.code as source,bv.specification spec,
 coalesce((select jsonb_agg(${doc}) from baseline_document r join document_version v on v.id=r.version_id join document d on d.id=v.doc_id where r.baseline_id=bv.id),'[]') docs
 from baseline_version bv join baseline b on b.id=bv.baseline_id join model m on m.id=b.model_id
 join order_line l on l.id=bv.source_line_id join sales_order o on o.id=l.order_id order by bv.created_at desc,bv.revision desc`,
        )
      : []
  if (!u.caps.includes('tech')) for (const b of baselines) b.docs = []
  const rules =
    staff || u.caps.includes('admin')
      ? versions
      : versions.map((r) => ({ ...r, author: '', docs: [], fields: r.fields.filter((f) => f.shared) }))
  return { lines, models, catalog: catalog.map((d) => d.item), baselines, rules, today: businessDate() }
}
export async function history(c: Conn, lineId: string) {
  return rows<Output<'history'>[number]>(
    c,
    sql`select a.action,u.name actor,a.description,to_char(a.created_at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI:SS') time
 from activity a join app_user u on u.id=a.actor where a.line_id=${lineId} order by a.id desc limit 300`,
  )
}
