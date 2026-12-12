import request from 'supertest'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import type { ProductSource } from '#/models/product'

process.env['DATABASE_URL'] ??=
  'postgresql://store:store_dev_password@127.0.0.1:5433/online_store?schema=public'
process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['NODE_ENV'] ??= 'test'

const product: ProductSource = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Кружка',
  description: null,
  price: { toFixed: (digits: number) => (19.5).toFixed(digits) },
  imageUrl: null,
  stock: 5,
  isActive: true,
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

beforeAll(() => {
  expect(app).toBeTypeOf('function')
})

describe('HTTP API через файловый роутер', () => {
  it('GET /api/health → 200 (проверка БД инъектирована)', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('ok')
    expect(response.body.data.database).toEqual({ status: 'up', latencyMs: 0.5 })
  })

  it('GET /api/products/:id → 200 с провалидированным uuid', async () => {
    const response = await request(app).get(`/api/products/${product.id}`)

    expect(response.status).toBe(200)
    expect(response.body.data.product.id).toBe(product.id)
    expect(response.body.data.product.price).toBe('19.50')
  })

  it('GET /api/products/:id с невалидным id → 400 VALIDATION_ERROR', async () => {
    const response = await request(app).get('/api/products/not-a-uuid')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('GET /api/products → 200 со списком и валидацией query', async () => {
    const response = await request(app).get('/api/products?limit=1')

    expect(response.status).toBe(200)
    expect(response.body.data.items).toHaveLength(1)
    expect(response.body.data.limit).toBe(1)

    const invalid = await request(app).get('/api/products?limit=0')
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('GET /api/profile без сессии → 401 от requireAuth', async () => {
    const response = await request(app).get('/api/profile')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHORIZED')
  })

  it('GET /api/unknown → 404 NOT_FOUND', async () => {
    const response = await request(app).get('/api/unknown')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('POST /api/auth/login без CSRF-токена → 403, с токеном → валидация 400', async () => {
    const withoutToken = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'password123' })

    expect(withoutToken.status).toBe(403)
    expect(withoutToken.body.error.code).toBe('CSRF_TOKEN_INVALID')

    const csrf = await request(app).get('/api/auth/csrf')
    expect(csrf.status).toBe(200)

    const token = csrf.body.data.csrfToken as string
    const invalidBody = await request(app)
      .post('/api/auth/login')
      .set('Cookie', `csrf_token=${token}`)
      .set('X-CSRF-Token', token)
      .send({ email: 'not-an-email', password: '' })

    expect(invalidBody.status).toBe(400)
    expect(invalidBody.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('POST /api/auth/register с коротким паролем → 400', async () => {
    const csrf = await request(app).get('/api/auth/csrf')
    const token = csrf.body.data.csrfToken as string

    const response = await request(app)
      .post('/api/auth/register')
      .set('Cookie', `csrf_token=${token}`)
      .set('X-CSRF-Token', token)
      .send({ email: 'user@example.com', password: 'short' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })
})
