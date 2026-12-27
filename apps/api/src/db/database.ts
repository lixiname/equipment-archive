import '../config.js'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql, type SQL } from 'drizzle-orm'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { root } from '../config.js'
export { sql }

const schema = process.env.TEST_SCHEMA
if (schema && !/^ea_test_[a-z0-9]+$/.test(schema)) throw Error('测试 schema 名无效')
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 6,
  connectionTimeoutMillis: 5000,
  options: schema ? '-c search_path=' + schema : undefined,
})
export const db = drizzle(pool)
export type Conn = Pick<typeof db, 'execute'>
export async function rows<T = Record<string, any>>(c: Conn, query: SQL) {
  return (await c.execute(query)).rows as T[]
}
export async function first<T = Record<string, any>>(c: Conn, query: SQL) {
  return (await rows<T>(c, query))[0]
}
export async function log(c: Conn, actor: string, line: string | null, action: string, text = '') {
  await c.execute(
    sql`insert into activity(actor,line_id,action,description) values(${actor},${line},${action},${text})`,
  )
}
export async function migrate() {
  if (!process.env.DATABASE_URL) throw Error('请先设置 DATABASE_URL 或启动本地数据库')
  const dir = join(root, 'apps/api/drizzle')
  await db.transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(522614302)`)
    await t.execute(
      sql`create table if not exists schema_migration (name text primary key,digest text not null, applied_at timestamptz default now())`,
    )
    for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      const content = (await readFile(join(dir, name), 'utf8')).replaceAll('\r\n', '\n')
      const digest = createHash('sha256').update(content).digest('hex')
      const found = await first(t, sql`select digest from schema_migration where name=${name}`)
      if (found) {
        if (found.digest !== digest) throw Error('已应用的迁移被改写 ' + name)
        continue
      }
      await t.execute(sql.raw(content))
      await t.execute(sql`insert into schema_migration(name,digest) values(${name},${digest})`)
    }
  })
}
