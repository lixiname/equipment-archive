import { port, host } from './config.js'
import { pool } from './db/database.js'
import { createServer } from './server.js'
await pool.query('select 1 from schema_migration limit 1')
const app = await createServer()
await app.listen(port, host)
console.log('设备档案工作台 http://' + host + ':' + port)
for (const s of ['SIGINT', 'SIGTERM'])
  process.once(s, async () => {
    await app.close()
    await pool.end()
  })
