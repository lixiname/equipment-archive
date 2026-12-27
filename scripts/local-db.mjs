import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'

if (process.platform !== 'win32') throw Error('请配置外部 DATABASE_URL，或用 docker compose 启动数据库。')
const { initdb, pg_ctl } = await import('@embedded-postgres/windows-x64')
const folder = resolve('.local'),
  data = resolve(folder, 'pg17'),
  env = resolve(folder, 'db.env')
const opts = { windowsHide: true, stdio: 'inherit' }
const ctl = (...args) => execFileSync(pg_ctl, ['-D', data, ...args], opts)
mkdirSync(folder, { recursive: true })
if (process.argv[2] === 'stop') {
  if (existsSync(resolve(data, 'postmaster.pid'))) ctl('stop', '-m', 'fast', '-w')
} else {
  if (!existsSync(env)) {
    if (existsSync(resolve(data, 'PG_VERSION'))) throw Error('本地数据库已存在，请恢复 .local/db.env')
    writeFileSync(
      env,
      'DATABASE_URL=postgresql://archive:' +
        randomBytes(26).toString('hex') +
        '@127.0.0.1:55438/postgres\nDEMO_MODE=1\n',
      { flag: 'wx', mode: 0o600 },
    )
  }
  const url = new URL(readFileSync(env, 'utf8').split(/\r?\n/)[0].slice('DATABASE_URL='.length))
  if (!existsSync(resolve(data, 'PG_VERSION'))) {
    const temp = resolve(folder, 'init-password')
    writeFileSync(temp, url.password, { mode: 0o600 })
    try {
      execFileSync(
        initdb,
        [
          '-D',
          data,
          '-U',
          'archive',
          '--pwfile=' + temp,
          '-A',
          'scram-sha-256',
          '-E',
          'UTF8',
          '--locale=C',
        ],
        opts,
      )
    } finally {
      unlinkSync(temp)
    }
  }
  if (spawnSync(pg_ctl, ['-D', data, 'status'], { windowsHide: true }).status !== 0)
    ctl('-l', resolve(folder, 'postgres.log'), '-o', '-h 127.0.0.1 -p ' + url.port, '-w', 'start')
  console.log('PostgreSQL on localhost:' + url.port)
}
