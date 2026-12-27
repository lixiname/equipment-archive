import 'reflect-metadata'
import {
  BadRequestException,
  Controller,
  Module,
  Get,
  Post,
  Param,
  Req,
  Res,
  HttpCode,
  HttpException,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { Request, Response, NextFunction } from 'express'
import express from 'express'
import { join } from 'node:path'
import { z } from 'zod'
import swagger from 'swagger-ui-express'
import { db } from './db/database.js'
import { login, logout, current, session, users, saveUser } from './access.js'
import { demo, root } from './config.js'
import { api, type Key } from './contracts.js'
import { openapi } from './openapi.js'
import { allow } from './business/rules.js'
import { changeLine } from './business/commands.js'
import { publish, recommend } from './business/catalog.js'
import { publishRule } from './business/categories.js'
import { createOrder } from './business/orders.js'
import { workspace, history } from './business/read.js'
import { getFile } from './business/files.js'

@Controller('api')
class ApiController {
  @Get('openapi.json') spec() {
    return openapi
  }
  @Get('files/:id') async file(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const user = await current(db, req)
    if (!user) throw new UnauthorizedException('请登录')
    if (!z.uuid().safeParse(id).success) throw new NotFoundException()
    const f = await getFile(db, user, id)
    res.setHeader('Content-Disposition', "inline; filename*=UTF-8''" + encodeURIComponent(f.name))
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'self'")
    res.type(f.mime).send(f.data)
  }
  @Post(':action')
  @HttpCode(200)
  async command(@Param('action') key: Key, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!Object.hasOwn(api, key)) throw new NotFoundException('未知操作')
    const route = api[key]
    if (!req.is('application/json')) throw new BadRequestException('请使用 JSON')
    const parsed = route.input.safeParse(req.body)
    if (!parsed.success) {
      const e = parsed.error.issues[0]
      throw new BadRequestException('请检查必填项、格式或取值范围（' + e.path.join('.') + '）')
    }
    // 分发前使用命令对应的严格 schema，拒绝多余字段。
    const x = parsed.data as any
    return db.transaction(
      async (t) => {
        const execute = async () => {
          if (key === 'session') return session(t, req)
          if (key === 'login' || key === 'demoLogin') return login(t, req, res, x)
          if (key === 'logout') return logout(t, req, res)
          const u = await current(t, req)
          if (!u) throw new UnauthorizedException('请重新登录')
          if (Array.isArray(route.access)) allow(route.access.some((a) => u.caps.includes(a)))
          switch (key) {
            case 'workspace':
              return workspace(t, u)
            case 'history':
              return history(t, x.lineId)
            case 'createOrder':
              return createOrder(t, u, x)
            case 'publishRule':
              return publishRule(t, u, x)
            case 'publish':
              return publish(t, u, x)
            case 'recommend':
              return recommend(t, u, x)
            case 'users':
              return users(t)
            case 'saveUser':
              return saveUser(t, u, x)
            default:
              return changeLine(t, u, { action: key, data: x })
          }
        }
        return route.output.parse(await execute())
      },
      key === 'workspace' ? { isolationLevel: 'repeatable read', accessMode: 'read only' } : undefined,
    )
  }
}
@Module({ controllers: [ApiController] })
class ApiModule {}
export async function createServer() {
  const app = await NestFactory.create(ApiModule, { bodyParser: false, logger: ['error', 'warn'] })
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store')
    if (demo && !['127.0.0.1', 'localhost'].includes(req.hostname)) return res.status(403).end()
    if (
      req.method === 'POST' &&
      (req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin &&
          !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin)))
    )
      return res.status(403).json({ message: '来源不匹配' })
    next()
  })
  app.use(express.json({ limit: '36mb' }))
  app.use('/api/swagger', swagger.serve, swagger.setup(openapi))
  app.use(express.static(join(root, 'apps/web/dist')))
  app.useGlobalFilters({
    catch(e: any, ctx) {
      const res = ctx.switchToHttp().getResponse<Response>()
      if (e instanceof HttpException) return res.status(e.getStatus()).json({ message: e.message })
      const code = e?.cause?.code || e?.code
      if (['23505', '40001', '40P01'].includes(code))
        return res.status(409).json({
          message: code === '23505' ? '编号、账号或文档版次重复，请核对' : '并发写入，请刷新后重试',
        })
      if (['23503', '23514', '22003'].includes(code))
        return res.status(400).json({ message: '违反数据约束，请核对关联和数值' })
      if (e?.status === 413) return res.status(413).json({ message: '上传内容总大小超限，请分批上传' })
      console.error(
        'request failure',
        e.name,
        code,
        e instanceof z.ZodError
          ? e.issues.slice(0, 2)
          : e?.cause?.message || e?.stack?.split('\n').slice(1, 3),
      )
      res.status(500).json({ message: '服务处理失败，请检查服务日志' })
    },
  })
  await app.init()
  return app
}
