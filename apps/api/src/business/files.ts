import { sql, type Conn, first } from '../db/database.js'
import type { User, Upload } from '../contracts.js'
import { check, allow } from './rules.js'

export async function saveFile(c: Conn, u: User, f: Upload, imageOnly = false): Promise<string> {
  const data = Buffer.from(f.data, 'base64')
  const valid =
    f.mime === 'image/png'
      ? data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : f.mime === 'image/jpeg'
        ? data[0] === 255 && data[1] === 216 && data[2] === 255
        : !imageOnly && data.subarray(0, 5).toString() === '%PDF-'
  check(valid && data.length <= 8388608, '文件格式不匹配或超过 8 MB，请使用 PDF、JPEG 或 PNG')
  const row = await first(
    c,
    sql`insert into asset (name,mime,data,owner_id) values(${f.name},${f.mime},decode(${f.data},'base64'),${u.id}) returning id`,
  )
  return row.id
}
export async function getFile(c: Conn, u: User, id: string) {
  const asset = await first(
    c,
    sql`select a.* from asset a where a.id=${id} and (
 (${u.caps.includes('orders')} and exists(select 1 from order_evidence where asset_id=a.id))
 or (${u.caps.includes('build')} and exists(select 1 from warehouse_photo where asset_id=a.id))
 or exists(select 1 from document_file f join document_version v on v.id=f.version_id
 where f.asset_id=a.id and (${u.caps.includes('tech')} or (${u.caps.includes('salesDocs')} and v.visibility='销售可查'
 and exists(select 1 from line_document r where r.version_id=v.id and removed_at is null)))))`,
  )
  allow(asset)
  return asset
}
