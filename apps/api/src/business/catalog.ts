import { sql, first, rows, log, type Conn } from '../db/database.js'
import type { Input, User, Line, Rule } from '../contracts.js'
import { check } from './rules.js'
import { saveFile } from './files.js'
// 新型号可以复用已经发布的文档版本，不复制原件，也不改变历史订单引用。
export async function recommend(c: Conn, u: User, x: Input<'recommend'>) {
  const found = await first(c, sql`select id from document_version where id=${x.versionId}`)
  check(found, '该文档版本不存在')
  for (const code of new Set(x.models)) {
    const added = await first(
      c,
      sql`insert into model_document(model_id,version_id)
   select id,${x.versionId} from model where code=${code} on conflict do nothing returning model_id`,
    )
    if (added) await log(c, u.id, null, '新增适用型号', code + ' · ' + x.versionId)
    else check(await first(c, sql`select id from model where code=${code}`), '找不到型号 ' + code)
  }
  return { ok: true }
}
export async function publish(c: Conn, u: User, x: Input<'publish'>) {
  check(x.purpose !== '设计原图' || x.visibility === '内部', '设计原图限内部使用')
  const d = await first(
    c,
    sql`insert into document(name,purpose) values(${x.name},${x.purpose})
 on conflict(name,purpose) do update set name=excluded.name returning id`,
  )
  const v = await first(
    c,
    sql`insert into document_version(doc_id,edition,visibility,created_by) values(${d.id},${x.edition},${x.visibility},${u.id}) returning id`,
  )
  for (const [i, f] of x.files.entries()) {
    const id = await saveFile(c, u, f, x.purpose.includes('图'))
    await c.execute(sql`insert into document_file values(${v.id},${id},${i})`)
  }
  for (const code of new Set(x.models)) {
    const m = await first(c, sql`select id from model where code=${code}`)
    check(m, '找不到型号 ' + code)
    await c.execute(sql`insert into model_document values(${m.id},${v.id})`)
  }
  await log(c, u.id, null, '发布文档', x.name + ' · ' + x.edition)
  return { id: v.id as string }
}
export async function setDocs(c: Conn, u: User, line: Line, ids: string[]) {
  const docs = new Map<string, string>()
  for (const id of ids) {
    const d = await first(
      c,
      sql`select d.purpose from document_version v join document d on d.id=v.doc_id
    join model_document md on md.version_id=v.id join model m on m.id=md.model_id where v.id=${id} and m.code=${line.model}`,
    )
    check(d, '资料版本不适用当前型号')
    check(!docs.has(d.purpose), '每种用途请选定一个版本')
    docs.set(d.purpose, id)
  }
  for (const old of line.docs) {
    if (docs.get(old.purpose) === old.id) docs.delete(old.purpose)
    else
      await c.execute(
        sql`update line_document set removed_at=now() where line_id=${line.id} and purpose=${old.purpose} and removed_at is null`,
      )
  }
  for (const [purpose, id] of docs)
    await c.execute(
      sql`insert into line_document(line_id,purpose,version_id,actor) values(${line.id},${purpose},${id},${u.id})`,
    )
  const refs = await rows(
    c,
    sql`select d.purpose,d.name,v.edition from line_document l join document_version v on v.id=l.version_id join document d on d.id=v.doc_id where line_id=${line.id} and removed_at is null`,
  )
  return refs.map((d) => d.name + ' ' + d.edition).join('、') || '已移除本行引用'
}
export async function approve(c: Conn, u: User, l: Line & { policy: Rule }, name: string) {
  const values = Object.fromEntries(
    Object.entries(l.spec).filter(([k]) =>
      l.policy.fields.some((f) => f.stage === '制造' && f.name === k && f.prefill),
    ),
  )
  check(
    l.progress.slice(0, 2).every((p) => !p.missing.length),
    '请先补齐研发资料和制造参数',
  )
  const b = await first(
    c,
    sql`insert into baseline(model_id,name) select model_id,${name} from order_line where id=${l.id}
 on conflict(model_id,name) do update set name=excluded.name returning id,model_id`,
  )
  const v = await first(
    c,
    sql`insert into baseline_version(baseline_id,model_id,source_line_id,revision,specification,actor)
 select ${b.id},${b.model_id},${l.id},coalesce(max(revision),0)+1,${JSON.stringify(values)}::jsonb,${u.id}
 from baseline_version where baseline_id=${b.id} returning id,revision`,
  )
  await c.execute(
    sql`insert into baseline_document select ${v.id},purpose,version_id from line_document where line_id=${l.id} and removed_at is null`,
  )
  return name + ' V' + v.revision
}
export async function applyBaseline(c: Conn, u: User, l: Line, id: string) {
  check(
    !l.origin && !l.docs.length && !Object.keys(l.spec).length,
    '仅在尚未填写资料或实装的新行选择起始版本',
  )
  const b = await first(
    c,
    sql`select b.name,v.revision from baseline_version v join baseline b on v.baseline_id=b.id join model m on m.id=b.model_id where v.id=${id} and m.code=${l.model}`,
  )
  check(b, '仅可选用本型号的基线')
  const refs = await rows(c, sql`select version_id from baseline_document where baseline_id=${id}`)
  await setDocs(
    c,
    u,
    l,
    refs.map((r) => r.version_id),
  )
  await c.execute(sql`update order_line set source_baseline_version_id=${id} where id=${l.id}`)
  return b.name + ' V' + b.revision + '，实装待生产核实'
}
