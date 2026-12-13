import { createServer, request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { Express } from 'express'
import request from 'supertest'
import { beforeAll, describe, expect, it, vi } from 'vitest'

process.env['RATE_LIMIT_MAX'] = '10000'
process.env['AUTH_RATE_LIMIT_MAX'] = '10000'
process.env['RATE_LIMIT_ENABLED'] = 'true'
process.env['TRUST_PROXY'] = 'false'

const { createApp } = await import('#/app')
const { env } = await import('#/config/env')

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
  expect(JSON.stringify(response.body)).not.toMatch(
    /stack|passwordHash|SELECT |prisma|postgresql:/i,
  )
}

async function csrfToken(agent: ReturnType<typeof request.agent>): Promise<string> {
  const response = await agent.get('/api/v1/auth/csrf')
  expect(response.status).toBe(200)
  return response.body.data.csrfToken as string
}

function listenOnLoopback(
  app: Express,
): Promise<{ server: ReturnType<typeof createServer>; port: number }> {
  return new Promise((resolve) => {
    const server = createServer(app)

    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      resolve({ server, port: address.port })
    })
  })
}

function getWithXff(port: number, localAddress: string, forwardedFor: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        path: '/api/v1/auth/csrf',
        method: 'GET',
        localAddress,
        headers: { 'X-Forwarded-For': forwardedFor },
      },
      (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode ?? 0))
      },
    )

    req.on('error', reject)
    req.end()
  })
}

beforeAll(() => {
  expect(app).toBeTypeOf('function')
  expect(env.COOKIE_SECURE).toBe(false)
  expect(env.TRUST_PROXY).toBe(false)
})

describe('security-http: заголовки безопасности', () => {
  it('Helmet выставляет базовые заголовки и убирает X-Powered-By', async () => {
    const response = await request(app).get('/api/v1/auth/csrf')

    expect(response.status).toBe(200)
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(response.headers['referrer-policy']).toBeDefined()
    expect(response.headers['cross-origin-resource-policy']).toBe('same-site')
    expect(response.headers['x-powered-by']).toBeUndefined()
    expect(response.headers['content-security-policy']).toBeUndefined()
  })

  it('HSTS не отправляется при COOKIE_SECURE=false', async () => {
    const response = await request(app).get('/api/v1/auth/csrf')

    expect(response.headers['strict-transport-security']).toBeUndefined()
  })

  it('ответы /api помечены Cache-Control: no-store', async () => {
    const response = await request(app).get('/api/v1/auth/csrf')

    expect(response.headers['cache-control']).toContain('no-store')
    expect(response.headers['pragma']).toBe('no-cache')
  })
})

describe('security-http: CORS', () => {
  it('разрешённый origin получает ACAO и credentials', async () => {
    const allowed = new URL(env.CORS_ORIGIN).origin
    const response = await request(app).get('/api/v1/auth/csrf').set('Origin', allowed)

    expect(response.headers['access-control-allow-origin']).toBe(allowed)
    expect(response.headers['access-control-allow-credentials']).toBe('true')
    expect(response.headers['vary']).toBe('Origin')
  })

  it('неизвестный origin не получает ACAO', async () => {
    const response = await request(app)
      .get('/api/v1/auth/csrf')
      .set('Origin', 'http://evil.example')

    expect(response.headers['access-control-allow-origin']).toBeUndefined()
    expect(response.headers['access-control-allow-credentials']).toBeUndefined()
  })
})

describe('security-http: методы, тело и ошибки', () => {
  it('неподдерживаемый метод → 405 с заголовком Allow', async () => {
    const agent = request.agent(app)
    const token = await csrfToken(agent)

    const response = await agent.post('/api/v1/health').set('X-CSRF-Token', token)

    expectError(response, 405, 'METHOD_NOT_ALLOWED')
    expect(response.headers['allow']).toContain('GET')
    expect(response.headers['allow']).toContain('OPTIONS')
  })

  it('тело больше 100kb → 413', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(
        JSON.stringify({ email: 'user@example.com', password: 'x', padding: 'a'.repeat(150_000) }),
      )

    expectError(response, 413, 'PAYLOAD_TOO_LARGE')
  })

  it('не-JSON Content-Type → 415', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'text/plain')
      .send('plain text')

    expectError(response, 415, 'UNSUPPORTED_MEDIA_TYPE')
  })

  it('битый JSON → 400', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')

    expectError(response, 400, 'INVALID_JSON')
  })

  it('ошибка 404 отдаётся в едином конверте без внутренних деталей', async () => {
    const response = await request(app).get('/api/v1/does-not-exist')

    expectError(response, 404, 'NOT_FOUND')
  })
})

describe('security-http: X-Forwarded-For не обходит rate limit', () => {
  it('разные XFF при TRUST_PROXY=false считаются одним ключом', async () => {
    const previousLimit = process.env['RATE_LIMIT_MAX']
    process.env['RATE_LIMIT_MAX'] = '2'

    // env читается при импорте модулей, поэтому экземпляр с малым лимитом
    // создаётся в отдельном реестре модулей.
    vi.resetModules()

    let server: ReturnType<typeof createServer> | undefined

    try {
      const { createApp: createLimitedApp } = await import('#/app')
      const limitedApp = await createLimitedApp()
      const { sessionPool } = await import('#/database/pool')

      // Свой loopback-адрес изолирует счётчик от других тестовых процессов,
      // которые ходят с 127.0.0.1 и пишут в ту же таблицу rate_limits.
      const clientAddress = '127.0.0.2'
      await sessionPool.query("DELETE FROM rate_limits WHERE key LIKE 'general:127.0.0.2%'")

      const listened = await listenOnLoopback(limitedApp)
      server = listened.server

      const first = await getWithXff(listened.port, clientAddress, '203.0.113.10')
      const second = await getWithXff(listened.port, clientAddress, '198.51.100.7')
      const third = await getWithXff(listened.port, clientAddress, '192.0.2.55')

      expect(first).toBe(200)
      expect(second).toBe(200)
      expect(third).toBe(429)
    } finally {
      if (server) {
        server.closeAllConnections()
        await new Promise<void>((resolve) => {
          server?.close(() => resolve())
        })
      }

      if (previousLimit === undefined) {
        delete process.env['RATE_LIMIT_MAX']
      } else {
        process.env['RATE_LIMIT_MAX'] = previousLimit
      }
    }
  })
})
