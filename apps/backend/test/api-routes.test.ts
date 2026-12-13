import request from 'supertest'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { ProductSource } from '#/models/product'

process.env['DATABASE_URL'] ??=
  'postgresql://store:store_dev_password@127.0.0.1:5433/online_store?schema=public'
process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['NODE_ENV'] ??= 'test'
process.env['RATE_LIMIT_MAX'] ??= '10000'
process.env['AUTH_RATE_LIMIT_MAX'] ??= '10000'

const product: ProductSource = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Кружка',
  description: null,
  price: { toFixed: (digits: number) => (19.5).toFixed(digits) },
  imageUrl: null,
  stock: 5,
  isActive: true,
  category: 'OTHER',
  brand: null,
  tagline: null,
  specs: null,
  isFeatured: false,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
}

vi.mock('#/database/prisma', () => ({
  prisma: {},
  pingDatabase: async () => ({ status: 'up', latencyMs: 0.5 }),
  disconnectDatabase: async () => undefined,
}))

vi.mock('#/repositories/product.repository', () => ({
  findActiveById: async (id: string) => (id === product.id ? product : null),
  findActivePage: async (query: { limit: number; offset: number }) => ({
    items: [product],
    total: 1,
    limit: query.limit,
    offset: query.offset,
  }),
}))

const { createApp } = await import('#/app')

const app = await createApp()

const VALIDATION_STATUS = 422

async function csrf(): Promise<{ token: string; cookie: string }> {
  const response = await request(app).get('/api/v1/auth/csrf')
  const token = response.body.data.csrfToken as string

  return { token, cookie: `csrf_token=${token}` }
}

beforeAll(() => {
  expect(app).toBeTypeOf('function')
})

describe('HTTP API v1 через файловый роутер', () => {
  it('GET /api/v1/health → 200 (проверка БД инъектирована)', async () => {
    const response = await request(app).get('/api/v1/health')

    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('ok')
    expect(response.body.data.database).toEqual({ status: 'up', latencyMs: 0.5 })
  })

  it('GET /api/v1/products/:id → 200 с провалидированным uuid', async () => {
    const response = await request(app).get(`/api/v1/products/${product.id}`)

    expect(response.status).toBe(200)
    expect(response.body.data.product.id).toBe(product.id)
    expect(response.body.data.product.price).toBe('19.50')
  })

  it('GET /api/v1/products/:id с невалидным id → ошибка валидации', async () => {
    const response = await request(app).get('/api/v1/products/not-a-uuid')

    expect(response.status).toBe(VALIDATION_STATUS)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('GET /api/v1/products → 200 со списком и валидацией query', async () => {
    const response = await request(app).get('/api/v1/products?limit=1')

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(response.body.data.items).toHaveLength(1)
    expect(response.body.meta.pagination.limit).toBe(1)
    expect(response.body.meta.requestId).toEqual(expect.any(String))

    const invalid = await request(app).get('/api/v1/products?limit=0')
    expect(invalid.status).toBe(VALIDATION_STATUS)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('GET /api/v1/profile без сессии → 401 от requireAuth', async () => {
    const response = await request(app).get('/api/v1/profile')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('GET /api/v1/unknown → 404 NOT_FOUND', async () => {
    const response = await request(app).get('/api/v1/unknown')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('старые пути без /v1 не зарегистрированы → 404', async () => {
    for (const path of [
      '/api/health',
      '/api/profile',
      '/api/products',
      `/api/products/${product.id}`,
      '/api/auth/csrf',
    ]) {
      const response = await request(app).get(path)

      expect(response.status, `ожидался 404 для ${path}`).toBe(404)
    }
  })

  it('POST /api/v1/auth/login без CSRF-токена → 403, с токеном → ошибка валидации', async () => {
    const withoutToken = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.com', password: 'password123' })

    expect(withoutToken.status).toBe(403)
    expect(withoutToken.body.error.code).toBe('CSRF_TOKEN_INVALID')

    const csrfToken = await csrf()
    expect(csrfToken.token.length).toBeGreaterThan(0)

    const invalidBody = await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', csrfToken.cookie)
      .set('X-CSRF-Token', csrfToken.token)
      .send({ email: 'not-an-email', password: '' })

    expect(invalidBody.status).toBe(VALIDATION_STATUS)
    expect(invalidBody.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('POST /api/v1/auth/register с коротким паролем → ошибка валидации', async () => {
    const csrfToken = await csrf()

    const response = await request(app)
      .post('/api/v1/auth/register')
      .set('Cookie', csrfToken.cookie)
      .set('X-CSRF-Token', csrfToken.token)
      .send({ email: 'user@example.com', password: 'short' })

    expect(response.status).toBe(VALIDATION_STATUS)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('неподдерживаемый метод на существующем пути → 405 с Allow', async () => {
    // CSRF-защита выполняется раньше роутера, поэтому токен обязателен
    const csrfToken = await csrf()

    const health = await request(app)
      .put('/api/v1/health')
      .set('Cookie', csrfToken.cookie)
      .set('X-CSRF-Token', csrfToken.token)

    expect(health.status).toBe(405)
    expect(health.body.error.code).toBe('METHOD_NOT_ALLOWED')
    expect(health.headers['allow']).toBe('GET, HEAD, OPTIONS')

    const products = await request(app)
      .post('/api/v1/products')
      .set('Cookie', csrfToken.cookie)
      .set('X-CSRF-Token', csrfToken.token)
      .send({})

    expect(products.status).toBe(405)
    expect(products.headers['allow']).toBe('GET, HEAD, OPTIONS')

    const productResponse = await request(app)
      .delete(`/api/v1/products/${product.id}`)
      .set('Cookie', csrfToken.cookie)
      .set('X-CSRF-Token', csrfToken.token)

    expect(productResponse.status).toBe(405)
    expect(productResponse.headers['allow']).toBe('GET, HEAD, OPTIONS')
  })

  it('OPTIONS обслуживается без 405 (CORS-middleware отвечает раньше роутера)', async () => {
    const response = await request(app).options('/api/v1/products')

    expect([200, 204]).toContain(response.status)
  })

  it('HEAD на GET-маршруте обслуживается автоматически', async () => {
    const response = await request(app).head('/api/v1/health')

    expect(response.status).toBe(200)
  })
})
