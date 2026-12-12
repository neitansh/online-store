import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { csrfProtection } from '#/middleware/csrf'
import { errorHandler } from '#/middleware/error-handler'

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use(csrfProtection)

  app.get('/safe', (_req, res) => {
    res.json({ data: { ok: true } })
  })

  app.post('/unsafe', (_req, res) => {
    res.json({ data: { ok: true } })
  })

  app.use(errorHandler)
  return app
}

const app = buildApp()

describe('CSRF-защита', () => {
  it('пропускает GET без токена', async () => {
    const response = await request(app).get('/safe')

    expect(response.status).toBe(200)
    expect(response.body.data.ok).toBe(true)
  })

  it('отклоняет POST без токена', async () => {
    const response = await request(app).post('/unsafe').send({})

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST, когда токен в заголовке не совпадает с cookie', async () => {
    const response = await request(app)
      .post('/unsafe')
      .set('Cookie', 'csrf_token=abc')
      .set('X-CSRF-Token', 'xyz')
      .send({})

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('пропускает POST при совпадении cookie и заголовка', async () => {
    const response = await request(app)
      .post('/unsafe')
      .set('Cookie', 'csrf_token=abc')
      .set('X-CSRF-Token', 'abc')
      .send({})

    expect(response.status).toBe(200)
    expect(response.body.data.ok).toBe(true)
  })

  it('отклоняет POST с чужим Origin', async () => {
    const response = await request(app)
      .post('/unsafe')
      .set('Origin', 'http://evil.example')
      .set('Cookie', 'csrf_token=abc')
      .set('X-CSRF-Token', 'abc')
      .send({})

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_ORIGIN_MISMATCH')
  })
})
