import { randomUUID } from 'node:crypto'

import type { Request, Response } from 'express'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

process.env['RATE_LIMIT_MAX'] = '10000'
process.env['AUTH_RATE_LIMIT_MAX'] = '10000'

const { createApp } = await import('#/app')
const { prisma } = await import('#/database/prisma')
const { createSessionTimeoutMiddleware } = await import('#/middleware/session-timeout')

const app = await createApp()
const PREFIX = 'security-test-'
const PASSWORD = 'CorrectHorseBatteryStaple1'

function uniqueEmail(label: string): string {
  return `${PREFIX}${label}-${randomUUID()}@example.com`
}

function sessionCookie(response: request.Response): string {
  const raw = response.headers['set-cookie']
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : []
  const cookie = cookies.find((value) => value.startsWith('online_store.sid='))

  if (!cookie) {
    throw new Error('Session cookie не установлена')
  }

  return cookie.split(';')[0] ?? cookie
}

type RequestAgent = ReturnType<typeof request.agent>

async function csrf(agent: RequestAgent): Promise<string> {
  const response = await agent.get('/api/v1/auth/csrf')
  expect(response.status).toBe(200)
  return response.body.data.csrfToken as string
}

async function register(
  agent: RequestAgent,
  email: string,
  extra: Record<string, unknown> = {},
): Promise<request.Response> {
  const token = await csrf(agent)
  return agent
    .post('/api/v1/auth/register')
    .set('X-CSRF-Token', token)
    .send({ email, password: PASSWORD, ...extra })
}

async function login(agent: RequestAgent, email: string, password: string) {
  const token = await csrf(agent)
  return agent
    .post('/api/v1/auth/login')
    .set('X-CSRF-Token', token)
    .send({ email, password })
}

beforeAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } })
})

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } })
})

describe('security: auth и сессии', () => {
  it('регистрация всегда создаёт USER и отклоняет mass assignment role/id', async () => {
    const agent = request.agent(app)
    const email = uniqueEmail('mass')

    const rejected = await register(agent, email, { role: 'ADMIN', id: randomUUID() })
    expect(rejected.status).toBe(422)
    expect(rejected.body.error.code).toBe('VALIDATION_ERROR')

    const created = await register(agent, email)
    expect(created.status).toBe(201)
    expect(created.body.data.user.role).toBe('USER')

    const stored = await prisma.user.findUnique({ where: { email } })
    expect(stored?.role).toBe('USER')
  })

  it('cookie сессии HttpOnly, SameSite=Lax, Path=/; logout инвалидирует сессию', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('logout'))
    expect(created.status).toBe(201)

    const rawCookies = created.headers['set-cookie']
    const cookieHeader = Array.isArray(rawCookies) ? rawCookies.join('; ') : (rawCookies ?? '')
    expect(cookieHeader).toContain('HttpOnly')
    expect(cookieHeader).toContain('SameSite=Lax')
    expect(cookieHeader).toContain('Path=/')

    const cookie = sessionCookie(created)
    const token = await csrf(agent)
    const logout = await agent.post('/api/v1/auth/logout').set('X-CSRF-Token', token)
    expect(logout.status).toBe(200)

    const reused = await request(app).get('/api/v1/profile').set('Cookie', cookie)
    expect(reused.status).toBe(401)
    expect(reused.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('session ID меняется после успешного входа (session fixation)', async () => {
    const agent = request.agent(app)
    const email = uniqueEmail('rotation')
    const created = await register(agent, email)
    expect(created.status).toBe(201)
    const before = sessionCookie(created)

    const loggedIn = await login(agent, email, PASSWORD)
    expect(loggedIn.status).toBe(200)
    const after = sessionCookie(loggedIn)

    expect(after).not.toBe(before)
  })

  it('несуществующий email и неверный пароль дают одинаковый публичный ответ', async () => {
    const agent = request.agent(app)
    const email = uniqueEmail('enum')
    const created = await register(agent, email)
    expect(created.status).toBe(201)

    const wrongPassword = await login(agent, email, 'wrong-password-value')
    const unknownEmail = await login(agent, uniqueEmail('missing'), 'wrong-password-value')

    expect(wrongPassword.status).toBe(401)
    expect(unknownEmail.status).toBe(401)
    expect(wrongPassword.body.error.code).toBe('UNAUTHENTICATED')
    expect(unknownEmail.body.error.code).toBe('UNAUTHENTICATED')
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message)
  })

  it('заблокированный пользователь теряет доступ по существующей сессии', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('blocked'))
    expect(created.status).toBe(201)
    const userId = created.body.data.user.id as string

    await prisma.user.update({ where: { id: userId }, data: { isBlocked: true } })
    const blocked = await agent.get('/api/v1/profile')

    expect(blocked.status).toBe(401)
    expect(blocked.body.error.code).toBe('UNAUTHENTICATED')

    await prisma.user.update({ where: { id: userId }, data: { isBlocked: false } })
  })

  it('absolute timeout уничтожает сессию независимо от последней активности', async () => {
    const middleware = createSessionTimeoutMiddleware({ idleMs: 1000, absoluteMs: 100 })
    const destroy = vi.fn((callback: (error?: unknown) => void) => callback())
    const req = {
      session: {
        userId: 'user-1',
        createdAt: Date.now() - 200,
        lastSeenAt: Date.now(),
        destroy,
      },
    } as unknown as Request
    const res = { clearCookie: vi.fn() } as unknown as Response
    const next = vi.fn()

    await middleware(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(next.mock.calls[0]?.[0]).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(destroy).toHaveBeenCalled()
  })

  it('idle timeout уничтожает сессию и отдаёт 401', async () => {
    const middleware = createSessionTimeoutMiddleware({ idleMs: 10, absoluteMs: 1000 })
    const destroy = vi.fn((callback: (error?: unknown) => void) => callback())
    const req = {
      session: {
        userId: 'user-1',
        createdAt: Date.now() - 100,
        lastSeenAt: Date.now() - 100,
        destroy,
      },
    } as unknown as Request
    const res = { clearCookie: vi.fn() } as unknown as Response
    const next = vi.fn()

    await middleware(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(next.mock.calls[0]?.[0]).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(destroy).toHaveBeenCalled()
    expect((res.clearCookie as ReturnType<typeof vi.fn>)).toHaveBeenCalled()
  })
})

describe('security: HTTP, CSRF и input validation', () => {
  it('security headers и no-store присутствуют, X-Powered-By отсутствует', async () => {
    const response = await request(app).get('/api/v1/health')

    expect(response.status).toBe(200)
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(response.headers['referrer-policy']).toBeDefined()
    expect(response.headers['cache-control']).toContain('no-store')
    expect(response.headers['x-powered-by']).toBeUndefined()
  })

  it('CSRF: отсутствие, неверный токен и чужой Origin отклоняются', async () => {
    const agent = request.agent(app)
    const noToken = await agent.post('/api/v1/auth/logout')
    expect(noToken.status).toBe(403)

    const token = await csrf(agent)
    const badToken = await agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', `${token}-tampered`)
    expect(badToken.status).toBe(403)

    const badOrigin = await agent
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', token)
    expect(badOrigin.status).toBe(403)
  })

  it('огромная пагинация отклоняется, SQL injection в поиске безопасен', async () => {
    const pagination = await request(app).get('/api/v1/products?limit=100000')
    expect(pagination.status).toBe(422)
    expect(pagination.body.error.code).toBe('VALIDATION_ERROR')

    const injection = await request(app).get(
      "/api/v1/products?q='%20OR%201%3D1%20--",
    )
    expect(injection.status).toBe(200)
    expect(injection.body.success).toBe(true)
  })

  it('защищённый профиль не принимает userId извне', async () => {
    const response = await request(app).get(
      '/api/v1/profile?userId=00000000-0000-4000-8000-000000000000',
    )
    expect(response.status).toBe(401)
  })
})
