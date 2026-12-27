import { migrate, pool } from './database.js'
import { seed } from './seed.js'
try {
  await migrate()
  if (process.argv[2] === 'seed') await seed()
  console.log('数据库已就绪')
} finally {
  await pool.end()
}
