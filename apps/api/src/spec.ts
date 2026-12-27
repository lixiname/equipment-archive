import { openapi } from './openapi.js'
import openapiTS, { astToString } from 'openapi-typescript'
import { root } from './config.js'
import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const json = JSON.stringify(openapi, null, 2) + '\n'
const types = astToString(await openapiTS(json))
for (const [name, content] of Object.entries({ 'openapi.json': json, 'api.d.ts': types })) {
  const path = join(root, 'packages/contracts', name)
  if (process.argv.includes('--check')) {
    if ((await readFile(path, 'utf8')).replaceAll('\r\n', '\n') !== content)
      throw Error('契约过期，请执行 pnpm contracts')
  } else await writeFile(path, content)
}
