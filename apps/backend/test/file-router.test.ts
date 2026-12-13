import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import express, { type RequestHandler } from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'

import { isAppError } from '#/lib/errors'
import {
  createFileRouter,
  discoverRoutes,
  RouteLoaderError,
  type RouteDefinition,
} from '#/routes/file-router'

const tempDirs: string[] = []

/**
 * Минимальный аналог app-уровневого error-handler: AppError превращается
 * в JSON-ответ со своим статусом, остальное уходит дальше.
 */
const appErrorHandler: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (!isAppError(error)) {
    next(error)
    return
  }

  res.status(error.status).json({ error: { code: error.code, message: error.message } })
}

function createAppWith(router: RequestHandler): express.Express {
  const app = express()

  app.use('/api', router)
  app.use(appErrorHandler)

  return app
}

async function makeDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(process.cwd(), 'test/.tmp-api-'))
  tempDirs.push(dir)

  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, content, 'utf8')
  }

  return dir
}

function describeRoutes(routes: RouteDefinition[]): string[] {
  return routes.map((route) => `${route.method} ${route.path}`)
}

async function expectLoaderError(
  promise: Promise<unknown>,
  code: RouteLoaderError['code'],
): Promise<RouteLoaderError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  )

  expect(error).toBeInstanceOf(RouteLoaderError)
  expect((error as RouteLoaderError).code).toBe(code)

  return error as RouteLoaderError
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  )
})

describe('файловый роутер: обнаружение маршрутов', () => {
  it('разворачивает вложенность, index, [id], несколько методов и middleware', async () => {
    const apiDir = await makeDir({
      'health.ts': `export const GET = (_req, res) => res.status(200).json({ data: { scope: 'health' } })
        export const validation = { GET: {} }
      `,
      'blog/index.ts': `
        export const GET = (_req, res) => res.status(200).json({ data: { scope: 'blog-list' } })
        export const POST = (_req, res) => res.status(201).json({ data: { scope: 'blog-create' } })
        export const validation = { GET: {}, POST: {} }
      `,
      'blog/[id].ts': `
        export const GET = (req, res) => res.status(200).json({ data: { id: req.params.id } })
        export const DELETE = (_req, res) => res.status(204).end()
        export const validation = { GET: {}, DELETE: {} }
      `,
      'blog/[id]/comments.ts': `export const GET = (_req, res) => res.status(200).json({ data: { scope: 'comments' } })
        export const validation = { GET: {} }
      `,
      'guarded.ts': `
        export const middleware = [
          (req, res, next) => {
            if (req.header('x-guard') !== 'ok') {
              res.status(401).json({ error: { code: 'UNAUTHORIZED' } })
              return
            }
            next()
          },
        ]
        export const GET = (_req, res) => res.status(200).json({ data: { guarded: true } })
        export const validation = { GET: {} }
      `,
      '_private/hidden.ts': `export const GET = (_req, res) => res.status(200).json({})
        export const validation = { GET: {} }
      `,
      '_ignore.ts': `export const GET = (_req, res) => res.status(200).json({})
        export const validation = { GET: {} }
      `,
      'blog/[id].test.ts': `export const GET = () => 'не маршрут'
        export const validation = { GET: {} }
      `,
      'nested/broken.spec.ts': `export const GET = () => 'не маршрут'
        export const validation = { GET: {} }
      `,
      'helpers.ts': `export const formatPrice = (value) => String(value)`,
    })

    const routes = await discoverRoutes(apiDir)

    expect(describeRoutes(routes)).toEqual([
      'GET /blog',
      'POST /blog',
      'GET /blog/:id',
      'DELETE /blog/:id',
      'GET /blog/:id/comments',
      'GET /guarded',
      'GET /health',
    ])

    expect(routes.every((route) => route.path.startsWith('/'))).toBe(true)
    expect(routes.some((route) => route.path.includes('_'))).toBe(false)

    const app = createAppWith(await createFileRouter({ apiDir }))

    const list = await request(app).get('/api/blog')
    expect(list.status).toBe(200)
    expect(list.body.data.scope).toBe('blog-list')

    const detail = await request(app).get('/api/blog/42')
    expect(detail.status).toBe(200)
    expect(detail.body.data.id).toBe('42')

    const remove = await request(app).delete('/api/blog/42')
    expect(remove.status).toBe(204)

    const guardWithoutHeader = await request(app).get('/api/guarded')
    expect(guardWithoutHeader.status).toBe(401)

    const guardWithHeader = await request(app).get('/api/guarded').set('X-Guard', 'ok')
    expect(guardWithHeader.status).toBe(200)
    expect(guardWithHeader.body.data.guarded).toBe(true)

    const hidden = await request(app).get('/api/_ignore')
    expect(hidden.status).toBe(404)
  })

  it('регистрирует статические маршруты раньше динамических', async () => {
    const apiDir = await makeDir({
      'products/index.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'list' } })
        export const validation = { GET: {} }
      `,
      'products/featured.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'featured' } })
        export const validation = { GET: {} }
      `,
      'products/[id].ts': `export const GET = (req, res) => res.json({ data: { scope: 'detail', id: req.params.id } })
        export const validation = { GET: {} }
      `,
      '[slug].ts': `export const GET = (req, res) => res.json({ data: { scope: 'root-slug', slug: req.params.slug } })
        export const validation = { GET: {} }
      `,
    })

    const routes = await discoverRoutes(apiDir)

    expect(describeRoutes(routes)).toEqual([
      'GET /products',
      'GET /products/featured',
      'GET /products/:id',
      'GET /:slug',
    ])

    const app = createAppWith(await createFileRouter({ apiDir }))

    const featured = await request(app).get('/api/products/featured')
    expect(featured.body.data.scope).toBe('featured')

    const detail = await request(app).get('/api/products/123')
    expect(detail.body.data.scope).toBe('detail')
  })
})

describe('файловый роутер: префикс версии и 405', () => {
  it('вложенная директория v1 даёт /api/v1/... без двойного префикса', async () => {
    const apiDir = await makeDir({
      'v1/health.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'v1-health' } })
        export const validation = { GET: {} }
      `,
      'v1/products/index.ts': `
        export const GET = (_req, res) => res.json({ data: { scope: 'v1-list' } })
        export const POST = (_req, res) => res.status(201).json({ data: { scope: 'v1-create' } })
        export const validation = { GET: {}, POST: {} }
      `,
      'v1/products/[id].ts': `export const GET = (req, res) => res.json({ data: { id: req.params.id } })
        export const validation = { GET: {} }
      `,
    })

    const routes = await discoverRoutes(apiDir)

    expect(describeRoutes(routes)).toEqual([
      'GET /v1/health',
      'GET /v1/products',
      'POST /v1/products',
      'GET /v1/products/:id',
    ])

    const app = createAppWith(await createFileRouter({ apiDir }))

    const health = await request(app).get('/api/v1/health')
    expect(health.status).toBe(200)
    expect(health.body.data.scope).toBe('v1-health')

    expect((await request(app).get('/api/health')).status).toBe(404)
    expect((await request(app).get('/api/v1/v1/health')).status).toBe(404)

    const detail = await request(app).get('/api/v1/products/42')
    expect(detail.status).toBe(200)
    expect(detail.body.data.id).toBe('42')
  })

  it('неподдерживаемый метод → 405 с Allow и кодом METHOD_NOT_ALLOWED', async () => {
    const apiDir = await makeDir({
      'health.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'health' } })
        export const validation = { GET: {} }
      `,
      'products/index.ts': `
        export const GET = (_req, res) => res.json({ data: { scope: 'list' } })
        export const POST = (_req, res) => res.status(201).json({ data: { scope: 'create' } })
        export const validation = { GET: {}, POST: {} }
      `,
      'products/[id].ts': `export const PATCH = (_req, res) => res.json({ data: { scope: 'patch' } })
        export const validation = { PATCH: {} }
      `,
    })

    const app = createAppWith(await createFileRouter({ apiDir }))

    const put = await request(app).put('/api/health')
    expect(put.status).toBe(405)
    expect(put.body.error.code).toBe('METHOD_NOT_ALLOWED')
    expect(put.headers['allow']).toBe('GET, HEAD, OPTIONS')

    const remove = await request(app).delete('/api/products')
    expect(remove.status).toBe(405)
    expect(remove.headers['allow']).toBe('GET, HEAD, POST, OPTIONS')

    const getOnPatchOnly = await request(app).get('/api/products/42')
    expect(getOnPatchOnly.status).toBe(405)
    expect(getOnPatchOnly.headers['allow']).toBe('PATCH, OPTIONS')

    const supported = await request(app).post('/api/products')
    expect(supported.status).toBe(201)
  })

  it('HEAD обслуживается через GET, OPTIONS отвечает Allow, 404 не съедается', async () => {
    const apiDir = await makeDir({
      'health.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'health' } })
        export const validation = { GET: {} }
      `,
    })

    const app = createAppWith(await createFileRouter({ apiDir }))

    const head = await request(app).head('/api/health')
    expect(head.status).toBe(200)

    const options = await request(app).options('/api/health')
    expect(options.status).toBe(204)
    expect(options.headers['allow']).toBe('GET, HEAD, OPTIONS')

    const missing = await request(app).get('/api/unknown')
    expect(missing.status).toBe(404)

    const postOnGetOnly = await request(app).post('/api/health')
    expect(postOnGetOnly.status).toBe(405)
  })
})

describe('файловый роутер: конфликты и ошибки', () => {
  it('падает на дубликате метода и пути', async () => {
    const apiDir = await makeDir({
      'dup.ts': `export const GET = (_req, res) => res.json({ data: 1 })
        export const validation = { GET: {} }
      `,
      'dup/index.ts': `export const GET = (_req, res) => res.json({ data: 2 })
        export const validation = { GET: {} }
      `,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'DUPLICATE_ROUTE')

    expect(error.message).toContain('GET /dup')
    expect(error.message).toContain('dup.ts')
    expect(error.message).toContain('dup/index.ts')
  })

  it('падает на конфликте foo.ts и foo/index.ts с разными методами', async () => {
    const apiDir = await makeDir({
      'foo.ts': `export const GET = (_req, res) => res.json({ data: 1 })
        export const validation = { GET: {} }
      `,
      'foo/index.ts': `export const POST = (_req, res) => res.json({ data: 2 })
        export const validation = { POST: {} }
      `,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'ROUTE_CONFLICT')

    expect(error.message).toContain('foo.ts')
    expect(error.message).toContain('foo/index.ts')
    expect(error.message).toContain('/foo')
  })

  it('падает на конфликте динамических сегментов одной формы', async () => {
    const apiDir = await makeDir({
      'products/[id].ts': `export const GET = (_req, res) => res.json({ data: 1 })
        export const validation = { GET: {} }
      `,
      'products/[slug].ts': `export const GET = (_req, res) => res.json({ data: 2 })
        export const validation = { GET: {} }
      `,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'DUPLICATE_ROUTE')

    expect(error.message).toContain('/products/:param')
    expect(error.message).toContain('[id].ts')
    expect(error.message).toContain('[slug].ts')
  })

  it('падает на недопустимом экспорте endpoint-файла', async () => {
    const apiDir = await makeDir({
      'broken.ts': `
        export const GET = (_req, res) => res.json({ data: 1 })
        export const get = (_req, res) => res.json({ data: 2 })
        export const validation = { GET: {} }
      `,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'INVALID_MODULE_EXPORT')

    expect(error.message).toContain('broken.ts')
    expect(error.message).toContain('get')
    expect(error.message).toContain('GET')
  })

  it('не пускает модули за пределы api-директории (path traversal через symlink)', async () => {
    const outsideDir = await makeDir({
      'outside.ts': `export const GET = (_req, res) => res.json({ data: 'outside' })
        export const validation = { GET: {} }
      `,
    })
    const apiDir = await makeDir({
      'ok.ts': `export const GET = (_req, res) => res.json({ data: 'ok' })
        export const validation = { GET: {} }
      `,
    })

    await symlink(path.join(outsideDir, 'outside.ts'), path.join(apiDir, 'escape.ts'))

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'MODULE_OUTSIDE_API_DIR')

    expect(error.message).toContain('escape.ts')
  })

  it('падает, если директория API недоступна', async () => {
    await expectLoaderError(
      createFileRouter({ apiDir: path.join(process.cwd(), 'test/.tmp-missing-api') }),
      'API_DIR_NOT_FOUND',
    )
  })
})
