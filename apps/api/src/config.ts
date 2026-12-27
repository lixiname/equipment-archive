import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import dotenv from 'dotenv'
import { existsSync } from 'node:fs'

export const root = fileURLToPath(new URL('../../../', import.meta.url))
const path = resolve(root, '.env')
if (existsSync(path)) dotenv.config({ path, quiet: true })
else if (!process.env.DATABASE_URL) dotenv.config({ path: resolve(root, '.local/db.env'), quiet: true })
export const demo = process.env.DEMO_MODE === '1'
export const host = process.env.HOST || '127.0.0.1'
if (
  demo &&
  (host !== '127.0.0.1' ||
    process.env.NODE_ENV === 'production' ||
    (process.env.DATABASE_URL &&
      !['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL).hostname)))
)
  throw Error('演示模式仅可在本机运行')
export const port = Number(process.env.PORT || 3200)
