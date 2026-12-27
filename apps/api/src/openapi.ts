import { z } from 'zod'
import { api } from './contracts.js'
function body(schema: z.ZodType) {
  const { $schema, ...result } = z.toJSONSchema(schema, { target: 'draft-2020-12' })
  return { 'application/json': { schema: result } }
}
export const openapi = {
  openapi: '3.1.0',
  info: { title: '设备档案 API', version: '0.1.0' },
  components: { securitySchemes: { cookieAuth: { type: 'apiKey', in: 'cookie', name: 'ea_session' } } },
  paths: {
    ...Object.fromEntries(
      Object.entries(api).map(([name, c]) => [
        '/api/' + name,
        {
          post: {
            operationId: name,
            security: c.access === 'public' ? [] : [{ cookieAuth: [] }],
            requestBody: { required: true, content: body(c.input) },
            responses: {
              200: { description: '成功', content: body(c.output) },
              default: { description: '请求失败', content: body(z.object({ message: z.string() })) },
            },
          },
        },
      ]),
    ),
    '/api/files/{id}': {
      get: {
        operationId: 'readFile',
        security: [{ cookieAuth: [] }],
        parameters: [
          { in: 'path', name: 'id', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: {
            description: '获准查阅的原件',
            content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
          },
        },
      },
    },
  },
}
