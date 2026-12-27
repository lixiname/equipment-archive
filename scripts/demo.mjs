// 本地演示限定于 Windows 上由 scripts/local-db.mjs 初始化的独立实例。
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
if (existsSync('.env') || process.env.DATABASE_URL || process.env.NODE_ENV === 'production')
  throw Error('已配置外部环境，请按 README 使用 db:migrate、db:seed 和 start。')
const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit', windowsHide: true })
run('scripts/local-db.mjs', 'start')
const { port } = await import('../apps/api/dist/config.js')
const { migrate, pool } = await import('../apps/api/dist/db/database.js')
const { seed } = await import('../apps/api/dist/db/seed.js')
await migrate()
await seed()
const server = await fetch('http://127.0.0.1:' + port + '/api/openapi.json', {
  signal: AbortSignal.timeout(2000),
})
  .then((r) => r.json())
  .catch(() => null)
if (server?.info?.title === '设备档案 API') {
  console.log('工作台已启动 http://127.0.0.1:' + port)
  await pool.end()
} else await import('../apps/api/dist/main.js')
