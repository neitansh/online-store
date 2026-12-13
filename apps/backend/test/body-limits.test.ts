import request from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'

process.env['RATE_LIMIT_MAX'] = '10000'
process.env['AUTH_RATE_LIMIT_MAX'] = '10000'

const { createApp } = await import('#/app')
const app = await createApp()

function expectError(response: request.Response, status: number, code: string): void {
  expect(response.status).toBe(status)
  expect(response.body).toMatchObject({
    success: false,
    data: null,
    error: { code },
    meta: { pagination: null },
  })
  expect(response.body.meta.requestId).toEqual(expect.any(String))
  expect(response.headers['x-request-id']).toBe(response.body.meta.requestId)
  expect(JSON.stringify(response.body)).not.toMatch(/stack|node_modules|DATABASE_URL|postgresql:/i)
}

beforeAll(() => {
  expect(app).toBeTypeOf('function')
})

describe('ограничения тела и Content-Type', () => {
  it('JSON больше 100kb → 413 PAYLOAD_TOO_LARGE', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'user@example.com', password: 'x', padding: 'a'.repeat(150_000) }))

    expectError(response, 413, 'PAYLOAD_TOO_LARGE')
  })

  it('text/plain на JSON-endpoint → 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'text/plain')
      .send('plain text')

    expectError(response, 415, 'UNSUPPORTED_MEDIA_TYPE')
  })

  it('application/xml на JSON-endpoint → 415', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .set('Content-Type', 'application/xml')
      .send('<user />')

    expectError(response, 415, 'UNSUPPORTED_MEDIA_TYPE')
  })

  it('bodyless POST без Content-Type не получает 415', async () => {
    const response = await request(app).post('/api/v1/auth/logout')

    expect(response.status).not.toBe(415)
    expect(response.body.success).toBe(false)
  })

  it('небольшой JSON проходит parser и доходит до CSRF/валидации, а не 413/415', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'user@example.com', password: 'password123' })

    expect([400, 401, 403, 422]).toContain(response.status)
    expect(response.body.error.code).not.toBe('PAYLOAD_TOO_LARGE')
    expect(response.body.error.code).not.toBe('UNSUPPORTED_MEDIA_TYPE')
  })
})
