import { UnauthorizedException, HttpException } from '@nestjs/common'
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import type { Request, Response } from 'express'
import { sql, log, first, rows, type Conn } from './db/database.js'
import { demo } from './config.js'
import { type User, type Input, type Output } from './contracts.js'
import { allow, check, conflict } from './business/rules.js'
const derive = promisify(scrypt)
export async function hashPassword(password: string) {
  check(password.length >= 10, '密码至少 10 位')
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + ((await derive(password, salt, 64)) as Buffer).toString('hex')
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const token = (req: Request) =>
  digest(req.headers.cookie?.match(/(?:^|;\s*)ea_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
const userSql = sql`select u.id,u.login,u.name,
 array(select ur.role_code from user_role ur where ur.user_id=u.id order by ur.role_code) roles,
 array(select distinct rp.capability from user_role ur join role_permission rp on rp.role_code=ur.role_code where ur.user_id=u.id) caps
 from app_user u`
export async function current(c: Conn, req: Request): Promise<User | null> {
  return (
    (await first<User>(
      c,
      sql`${userSql} join login_session s on s.user_id=u.id where s.digest=${token(req)} and u.enabled and (not u.demo or ${demo}) and s.expires>now()`,
    )) ?? null
  )
}
export async function session(c: Conn, req: Request): Promise<Output<'session'>> {
  return {
    user: await current(c, req),
    demo,
    profiles: !demo
      ? []
      : await rows(
          c,
          sql`select login,name,array(select role_code from user_role where user_id=u.id order by role_code) roles from app_user u where enabled and demo order by login`,
        ),
  }
}
export async function logout(c: Conn, req: Request, res: Response) {
  await c.execute(sql`delete from login_session where digest=${token(req)} or expires<now()`)
  res.clearCookie('ea_session', { path: '/' })
  return { ok: true }
}
const attempts = new Map<string, { n: number; reset: number }>()
export async function login(c: Conn, req: Request, res: Response, x: Input<'login'> | Input<'demoLogin'>) {
  const dev = !('password' in x)
  if (dev) allow(demo)
  const key = req.ip || 'local'
  if (!dev) {
    const rate = attempts.get(key)
    if (!rate || rate.reset < Date.now()) attempts.set(key, { n: 1, reset: Date.now() + 60000 })
    else if (++rate.n > 12) throw new HttpException('尝试过多，请稍后重试', 429)
  }
  const row = await first(
    c,
    sql`select id,password_hash from app_user where login=${x.login} and enabled and demo=${dev} for share`,
  )
  if (!dev) {
    const [salt, stored] = (row?.password_hash ?? 'invalid:' + '0'.repeat(128)).split(':')
    const bytes = (await derive(x.password, salt, 64)) as Buffer
    if (!timingSafeEqual(bytes, Buffer.from(stored, 'hex')))
      throw new UnauthorizedException('账号或密码有误')
  }
  if (!row) throw new UnauthorizedException('账号或密码有误')
  await logout(c, req, res)
  const secret = randomBytes(32).toString('hex')
  await c.execute(
    sql`insert into login_session values(${digest(secret)},${row.id},now()+interval '12 hours')`,
  )
  res.cookie('ea_session', secret, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 43200000,
    path: '/',
  })
  return first<User>(c, sql`${userSql} where u.id=${row.id}`)
}
export async function users(c: Conn) {
  return rows<Output<'users'>[number]>(
    c,
    sql`select id,login,name,enabled,version,demo,array(select role_code from user_role where user_id=u.id order by role_code) roles from app_user u order by login`,
  )
}
export async function saveUser(c: Conn, u: User, x: Input<'saveUser'>) {
  const roles = [...new Set(x.roles)]
  let id = x.id
  check(!roles.includes('archive') || roles.includes('engineer'), '请同时选择研发部的技术角色')
  const pass = x.password ? await hashPassword(x.password) : null
  if (id) {
    check(id !== u.id, '不能在当前会话修改自己的授权')
    const row = await first(
      c,
      sql`update app_user set name=${x.name}, enabled=${x.enabled},version=version+1,updated_at=now(),
   password_hash=coalesce(${pass},password_hash) where id=${id} and login=${x.login} and not demo and version=${x.version} returning id`,
    )
    if (!row) conflict('用户版本变化或为只读示例账号')
    await c.execute(sql`delete from user_role where user_id=${id}`)
    await c.execute(sql`delete from login_session where user_id=${id}`)
  } else {
    check(pass, '请设置初始密码')
    id = (
      await first(
        c,
        sql`insert into app_user(login,name,password_hash,enabled) values(${x.login},${x.name},${pass},${x.enabled}) returning id`,
      )
    ).id
  }
  for (const role of roles) await c.execute(sql`insert into user_role values(${id},${role})`)
  await log(c, u.id, null, '用户授权', x.login + ' ' + roles.join(','))
  return { ok: true }
}
