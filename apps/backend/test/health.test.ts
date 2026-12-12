import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createHealthHandler } from '#/services/health.service'

function appWith(check: Parameters<typeof createHealthHandler>[0]) {
  const app = express()
  app.get('/api/health', createHealthHandler(check))
  return app
}

describe('GET /api/health', () => {
  it('возвращает 200 и реальную задержку, когда БД доступна', async () => {
    const response = await request(
      appWith(async () => ({ status: 'up', latencyMs: 1.25 })),
    ).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body.data.status).toBe('ok')
    expect(response.body.data.database).toEqual({ status: 'up', latencyMs: 1.25 })
    expect(response.body.data.uptime).toBeTypeOf('number')
    expect(response.body.data.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(response.body.data.version).toBeTypeOf('string')
  })

  it('возвращает 503 и status degraded, когда БД недоступна', async () => {
    const response = await request(
      appWith(async () => ({ status: 'down', latencyMs: 2.5 })),
    ).get('/api/health')

    expect(response.status).toBe(503)
    expect(response.body.data.status).toBe('degraded')
    expect(response.body.data.database).toEqual({ status: 'down', latencyMs: 2.5 })
  })
})
