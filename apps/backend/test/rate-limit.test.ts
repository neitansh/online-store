import { randomUUID } from 'node:crypto'

import express from 'express'
import { MemoryStore } from 'express-rate-limit'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'

import { sendSuccess } from '#/lib/http'
import { PostgresRateLimitStore } from '#/lib/rate-limit-store'
import { errorHandler } from '#/middleware/error-handler'
import { createRateLimiter } from '#/middleware/rate-limit'
import { requestId } from '#/middleware/request-id'

function buildApp(limit: number, windowMs: number, skipHealth = false) {
  const app = express()
  app.use(requestId)
  app.use(
    '/api/v1',
    createRateLimiter({
      windowMs,
      limit,
      prefix: 'test',
      store: new MemoryStore(),
      skipHealth,
    }),
  )
  app.get('/api/v1/ping', (_req, res) => sendSuccess(res, { ok: true }))
  app.get('/api/v1/health', (_req, res) => sendSuccess(res, { status: 'ok' }))
  app.use(errorHandler)
  return app
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

describe('rate limiter', () => {
  afterEach(() => {
    // MemoryStore живёт только внутри тестового приложения.
  })

  it('пропускает запросы в пределах лимита, затем отдаёт 429 в едином конверте', async () => {
    const app = buildApp(2, 60)

    expect((await request(app).get('/api/v1/ping')).status).toBe(200)
    expect((await request(app).get('/api/v1/ping')).status).toBe(200)

    const blocked = await request(app).get('/api/v1/ping')

    expect(blocked.status).toBe(429)
    expect(blocked.body).toMatchObject({
      success: false,
      data: null,
      error: { code: 'RATE_LIMITED' },
      meta: { pagination: null },
    })
    expect(blocked.body.meta.requestId).toEqual(expect.any(String))
    expect(blocked.headers['x-request-id']).toBe(blocked.body.meta.requestId)
    expect(blocked.headers['ratelimit']).toBeDefined()
  })

  it('после окна снова разрешает запросы', async () => {
    const app = buildApp(1, 40)

    expect((await request(app).get('/api/v1/ping')).status).toBe(200)
    expect((await request(app).get('/api/v1/ping')).status).toBe(429)

    await wait(60)

    expect((await request(app).get('/api/v1/ping')).status).toBe(200)
  })

  it('healthcheck исключён из общего лимита', async () => {
    const app = buildApp(1, 60, true)

    for (let index = 0; index < 5; index += 1) {
      expect((await request(app).get('/api/v1/health')).status).toBe(200)
    }
  })


  it('авторизационный лимит строже общего и не блокирует обычные запросы', async () => {
    const app = express()
    app.use(requestId)
    app.use(
      '/api/v1/auth/login',
      createRateLimiter({
        windowMs: 60_000,
        limit: 1,
        prefix: 'auth-test',
        store: new MemoryStore(),
      }),
    )
    app.use(
      '/api/v1',
      createRateLimiter({
        windowMs: 60_000,
        limit: 5,
        prefix: 'general-test',
        store: new MemoryStore(),
      }),
    )
    app.post('/api/v1/auth/login', (_req, res) => sendSuccess(res, { ok: true }))
    app.get('/api/v1/ping', (_req, res) => sendSuccess(res, { ok: true }))
    app.use(errorHandler)

    expect((await request(app).post('/api/v1/auth/login')).status).toBe(200)
    expect((await request(app).post('/api/v1/auth/login')).status).toBe(429)
    expect((await request(app).get('/api/v1/ping')).status).toBe(200)
  })

  it('Postgres-store атомарно увеличивает общий счётчик', async () => {
    const store = new PostgresRateLimitStore(60_000)
    const key = `test:${randomUUID()}`

    try {
      expect((await store.increment(key)).totalHits).toBe(1)
      expect((await store.increment(key)).totalHits).toBe(2)
      expect((await store.get(key))?.totalHits).toBe(2)
    } finally {
      await store.resetKey(key)
    }
  })
})
