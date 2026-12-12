import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'

import {
  createFileRouter,
  discoverRoutes,
  RouteLoaderError,
  type RouteDefinition,
} from '#/routes/file-router'

const tempDirs: string[] = []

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
      'health.ts': `export const GET = (_req, res) => res.status(200).json({ data: { scope: 'health' } })`,
      'blog/index.ts': `
        export const GET = (_req, res) => res.status(200).json({ data: { scope: 'blog-list' } })
        export const POST = (_req, res) => res.status(201).json({ data: { scope: 'blog-create' } })
      `,
      'blog/[id].ts': `
        export const GET = (req, res) => res.status(200).json({ data: { id: req.params.id } })
        export const DELETE = (_req, res) => res.status(204).end()
      `,
      'blog/[id]/comments.ts': `export const GET = (_req, res) => res.status(200).json({ data: { scope: 'comments' } })`,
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
      `,
      '_private/hidden.ts': `export const GET = (_req, res) => res.status(200).json({})`,
      '_ignore.ts': `export const GET = (_req, res) => res.status(200).json({})`,
      'blog/[id].test.ts': `export const GET = () => 'не маршрут'`,
      'nested/broken.spec.ts': `export const GET = () => 'не маршрут'`,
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

    const app = express()
    app.use('/api', await createFileRouter({ apiDir }))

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
      'products/index.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'list' } })`,
      'products/featured.ts': `export const GET = (_req, res) => res.json({ data: { scope: 'featured' } })`,
      'products/[id].ts': `export const GET = (req, res) => res.json({ data: { scope: 'detail', id: req.params.id } })`,
      '[slug].ts': `export const GET = (req, res) => res.json({ data: { scope: 'root-slug', slug: req.params.slug } })`,
    })

    const routes = await discoverRoutes(apiDir)

    expect(describeRoutes(routes)).toEqual([
      'GET /products',
      'GET /products/featured',
      'GET /products/:id',
      'GET /:slug',
    ])

    const app = express()
    app.use('/api', await createFileRouter({ apiDir }))

    const featured = await request(app).get('/api/products/featured')
    expect(featured.body.data.scope).toBe('featured')

    const detail = await request(app).get('/api/products/123')
    expect(detail.body.data.scope).toBe('detail')
  })
})

describe('файловый роутер: конфликты и ошибки', () => {
  it('падает на дубликате метода и пути', async () => {
    const apiDir = await makeDir({
      'dup.ts': `export const GET = (_req, res) => res.json({ data: 1 })`,
      'dup/index.ts': `export const GET = (_req, res) => res.json({ data: 2 })`,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'DUPLICATE_ROUTE')

    expect(error.message).toContain('GET /dup')
    expect(error.message).toContain('dup.ts')
    expect(error.message).toContain('dup/index.ts')
  })

  it('падает на конфликте foo.ts и foo/index.ts с разными методами', async () => {
    const apiDir = await makeDir({
      'foo.ts': `export const GET = (_req, res) => res.json({ data: 1 })`,
      'foo/index.ts': `export const POST = (_req, res) => res.json({ data: 2 })`,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'ROUTE_CONFLICT')

    expect(error.message).toContain('foo.ts')
    expect(error.message).toContain('foo/index.ts')
    expect(error.message).toContain('/foo')
  })

  it('падает на конфликте динамических сегментов одной формы', async () => {
    const apiDir = await makeDir({
      'products/[id].ts': `export const GET = (_req, res) => res.json({ data: 1 })`,
      'products/[slug].ts': `export const GET = (_req, res) => res.json({ data: 2 })`,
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
      `,
    })

    const error = await expectLoaderError(createFileRouter({ apiDir }), 'INVALID_MODULE_EXPORT')

    expect(error.message).toContain('broken.ts')
    expect(error.message).toContain('get')
    expect(error.message).toContain('GET')
  })

  it('не пускает модули за пределы api-директории (path traversal через symlink)', async () => {
    const outsideDir = await makeDir({
      'outside.ts': `export const GET = (_req, res) => res.json({ data: 'outside' })`,
    })
    const apiDir = await makeDir({
      'ok.ts': `export const GET = (_req, res) => res.json({ data: 'ok' })`,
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
