import { randomUUID } from 'node:crypto'

import argon2 from 'argon2'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env['RATE_LIMIT_MAX'] = '10000'
process.env['AUTH_RATE_LIMIT_MAX'] = '10000'

const { createApp } = await import('#/app')
const { prisma } = await import('#/database/prisma')
const { env } = await import('#/config/env')
const { accountThrottleKey, readFailureCount } = await import('#/lib/login-throttle')

const app = await createApp()

// Уникальный префикс запуска: параллельный прогон этого же файла иначе
// удалил бы пользователей соседнего процесса в beforeAll/afterAll.
const RUN_ID = randomUUID().slice(0, 8)
const PREFIX = `security-auth-test-${RUN_ID}-`
const PASSWORD = 'CorrectHorseBatteryStaple1'
const LONG_PASSPHRASE = `длинная-парольная-фраза-${'x'.repeat(90)}`

const createdEmails: string[] = []

function uniqueEmail(label: string): string {
  const email = `${PREFIX}${label}-${randomUUID()}@example.com`
  createdEmails.push(email)
  return email
}

interface StoredSession {
  cookie?: Record<string, string | number | boolean | null>
  userId?: string
  role?: string
  createdAt?: number
  lastSeenAt?: number
}

function sessionCookie(response: request.Response): string {
  const raw = response.headers['set-cookie']
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : []
  const cookie = cookies.find((value) => value.startsWith('online_store.sid='))

  if (!cookie) {
    throw new Error('Session cookie не установлена')
  }

  return cookie
}

/** Значение cookie — `s:<sid>.<hmac>`; в таблице session лежит только sid. */
function sessionId(cookie: string): string {
  const pair = cookie.split(';')[0] ?? ''
  const value = decodeURIComponent(pair.slice(pair.indexOf('=') + 1))
  const unsigned = value.startsWith('s:') ? value.slice(2) : value
  const dot = unsigned.lastIndexOf('.')

  return dot === -1 ? unsigned : unsigned.slice(0, dot)
}

async function findSession(cookie: string) {
  return prisma.session.findUnique({ where: { sid: sessionId(cookie) } })
}

async function patchSession(cookie: string, patch: Partial<StoredSession>): Promise<void> {
  const sid = sessionId(cookie)
  const row = await prisma.session.findUnique({ where: { sid }, select: { sess: true } })

  if (!row) {
    throw new Error('Строка сессии не найдена в БД')
  }

  const current = row.sess as StoredSession

  await prisma.session.update({
    where: { sid },
    data: { sess: { ...current, ...patch } },
  })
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
  password = PASSWORD,
): Promise<request.Response> {
  const token = await csrf(agent)
  return agent.post('/api/v1/auth/register').set('X-CSRF-Token', token).send({ email, password })
}

async function login(
  agent: RequestAgent,
  email: string,
  password: string,
): Promise<request.Response> {
  const token = await csrf(agent)
  return agent.post('/api/v1/auth/login').set('X-CSRF-Token', token).send({ email, password })
}

async function timed<T>(action: () => Promise<T>): Promise<{ result: T; elapsedMs: number }> {
  const startedAt = performance.now()
  const result = await action()
  return { result, elapsedMs: performance.now() - startedAt }
}

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0)
}

beforeAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } })
})

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } })
  await prisma.rateLimit.deleteMany({
    where: { key: { in: createdEmails.map((email) => accountThrottleKey(email)) } },
  })
})

describe('security-auth: сессии', () => {
  it('уничтоженная сессия больше не принимается и удалена из БД', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('logout'))
    expect(created.status).toBe(201)

    const cookie = sessionCookie(created)
    expect(await findSession(cookie)).not.toBeNull()

    const token = await csrf(agent)
    const logout = await agent.post('/api/v1/auth/logout').set('X-CSRF-Token', token)
    expect(logout.status).toBe(200)

    expect(await findSession(cookie)).toBeNull()

    const reused = await request(app).get('/api/v1/profile').set('Cookie', cookie)
    expect(reused.status).toBe(401)
    expect(reused.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('session ID меняется после успешного входа', async () => {
    const agent = request.agent(app)
    const email = uniqueEmail('rotation')
    const created = await register(agent, email)
    expect(created.status).toBe(201)
    const before = sessionId(sessionCookie(created))

    const loggedIn = await login(agent, email, PASSWORD)
    expect(loggedIn.status).toBe(200)
    const after = sessionId(sessionCookie(loggedIn))

    expect(after).not.toBe(before)
    expect(await prisma.session.findUnique({ where: { sid: before } })).toBeNull()
  })

  it('idle timeout по lastSeenAt в БД даёт 401 и удаляет сессию', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('idle'))
    expect(created.status).toBe(201)

    const cookie = sessionCookie(created)
    const idleMs = env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000

    await patchSession(cookie, {
      createdAt: Date.now(),
      lastSeenAt: Date.now() - idleMs - 60_000,
    })

    const response = await request(app).get('/api/v1/profile').set('Cookie', cookie)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHENTICATED')
    expect(await findSession(cookie)).toBeNull()
  })

  it('absolute timeout по createdAt в БД даёт 401 независимо от активности', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('absolute'))
    expect(created.status).toBe(201)

    const cookie = sessionCookie(created)
    const absoluteMs = env.SESSION_ABSOLUTE_TIMEOUT_HOURS * 3_600_000

    await patchSession(cookie, {
      createdAt: Date.now() - absoluteMs - 60_000,
      lastSeenAt: Date.now(),
    })

    const response = await request(app).get('/api/v1/profile').set('Cookie', cookie)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHENTICATED')
    expect(await findSession(cookie)).toBeNull()
  })

  it('блокировка аккаунта отзывает существующую сессию', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('blocked'))
    expect(created.status).toBe(201)

    const userId = created.body.data.user.id as string
    const cookie = sessionCookie(created)

    await prisma.user.update({ where: { id: userId }, data: { isBlocked: true } })

    const blocked = await request(app).get('/api/v1/profile').set('Cookie', cookie)
    expect(blocked.status).toBe(401)
    expect(blocked.body.error.code).toBe('UNAUTHENTICATED')
    expect(await findSession(cookie)).toBeNull()

    const relogin = await login(
      request.agent(app),
      created.body.data.user.email as string,
      PASSWORD,
    )
    expect(relogin.status).toBe(401)
    expect(relogin.body.error.code).toBe('UNAUTHENTICATED')

    await prisma.user.update({ where: { id: userId }, data: { isBlocked: false } })
  })

  it('cookie сессии: HttpOnly, SameSite=Lax, Path=/, срок жизни, без Secure при COOKIE_SECURE=false', async () => {
    const agent = request.agent(app)
    const created = await register(agent, uniqueEmail('cookie'))
    expect(created.status).toBe(201)

    const cookie = sessionCookie(created)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')

    // Cookie обязана быть persistent: express-session сериализует maxAge
    // как Expires, поэтому проверяем именно наличие срока жизни и его
    // величину, а не конкретное имя атрибута.
    const expires = /Expires=([^;]+)/.exec(cookie)?.[1]
    const maxAge = /Max-Age=(\d+)/.exec(cookie)?.[1]
    expect(Boolean(expires) || Boolean(maxAge)).toBe(true)

    const ttlMs = env.SESSION_TTL_HOURS * 3_600_000
    if (expires) {
      const ttlLeft = new Date(expires).getTime() - Date.now()
      expect(ttlLeft).toBeGreaterThan(ttlMs - 300_000)
      expect(ttlLeft).toBeLessThanOrEqual(ttlMs)
    }

    expect(env.COOKIE_SECURE).toBe(false)
    expect(cookie).not.toContain('Secure')
  })
})

describe('security-auth: перебор паролей и перехеширование', () => {
  it('несуществующий email и неверный пароль неразличимы по ответу и времени', async () => {
    const email = uniqueEmail('enum-known')
    const agent = request.agent(app)
    expect((await register(agent, email)).status).toBe(201)

    // Прогрев: первый вызов создаёт dummy-хеш, его стоимость не должна
    // попадать в замер.
    await login(request.agent(app), uniqueEmail('enum-warmup'), 'wrong-password-value')

    const wrongPasswordDurations: number[] = []
    const unknownEmailDurations: number[] = []
    const wrongPasswordResponses: request.Response[] = []
    const unknownEmailResponses: request.Response[] = []

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const wrong = await timed(() => login(request.agent(app), email, 'wrong-password-value'))
      wrongPasswordDurations.push(wrong.elapsedMs)
      wrongPasswordResponses.push(wrong.result)

      const unknown = await timed(() =>
        login(request.agent(app), uniqueEmail('enum-missing'), 'wrong-password-value'),
      )
      unknownEmailDurations.push(unknown.elapsedMs)
      unknownEmailResponses.push(unknown.result)
    }

    const wrong = wrongPasswordResponses[0]!

    for (const response of [...wrongPasswordResponses, ...unknownEmailResponses]) {
      expect(response.status).toBe(401)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('UNAUTHENTICATED')
      expect(response.body.error.message).toBe(wrong.body.error.message)
    }

    const knownMedian = median(wrongPasswordDurations)
    const unknownMedian = median(unknownEmailDurations)
    const ratio = Math.max(knownMedian, unknownMedian) / Math.min(knownMedian, unknownMedian)

    expect(ratio).toBeLessThanOrEqual(2.5)
  })

  it('неудачные попытки замедляются, но не блокируют верный пароль', async () => {
    const email = uniqueEmail('throttle')
    const agent = request.agent(app)
    expect((await register(agent, email)).status).toBe(201)

    const durations: number[] = []
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const failed = await timed(() => login(request.agent(app), email, 'wrong-password-value'))
      expect(failed.result.status).toBe(401)
      durations.push(failed.elapsedMs)
    }

    expect(await readFailureCount(email)).toBe(3)
    expect(durations[2]! - durations[0]!).toBeGreaterThanOrEqual(150)
    expect(durations[1]!).toBeGreaterThanOrEqual(durations[0]! - 50)

    const success = await timed(() => login(agent, email, PASSWORD))
    expect(success.result.status).toBe(200)
    expect(success.result.body.data.user.email).toBe(email)

    expect(await readFailureCount(email)).toBe(0)
    expect(
      await prisma.rateLimit.findUnique({ where: { key: accountThrottleKey(email) } }),
    ).toBeNull()
  })

  it('параметры Argon2 обновляются при входе, старый пароль продолжает работать', async () => {
    const email = uniqueEmail('rehash')
    const legacyHash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 8192,
      timeCost: 1,
      parallelism: 1,
    })

    await prisma.user.create({ data: { email, passwordHash: legacyHash } })

    const loggedIn = await login(request.agent(app), email, PASSWORD)
    expect(loggedIn.status).toBe(200)

    const stored = await prisma.user.findUnique({
      where: { email },
      select: { passwordHash: true },
    })
    expect(stored?.passwordHash).not.toBe(legacyHash)
    expect(
      argon2.needsRehash(stored!.passwordHash, { memoryCost: 19456, timeCost: 2, parallelism: 1 }),
    ).toBe(false)
    expect(await argon2.verify(stored!.passwordHash, PASSWORD)).toBe(true)

    const again = await login(request.agent(app), email, PASSWORD)
    expect(again.status).toBe(200)
  })
})

describe('security-auth: валидация и утечки', () => {
  it('пароль длиннее 128 символов отклоняется на 422, длинная passphrase принимается', async () => {
    const agent = request.agent(app)
    const email = uniqueEmail('length')

    const tooLong = await register(agent, email, 'a'.repeat(129))
    expect(tooLong.status).toBe(422)
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR')

    const created = await register(agent, email, LONG_PASSPHRASE)
    expect(created.status).toBe(201)

    const tooLongLogin = await login(request.agent(app), email, 'a'.repeat(129))
    expect(tooLongLogin.status).toBe(422)

    const accepted = await login(request.agent(app), email, LONG_PASSPHRASE)
    expect(accepted.status).toBe(200)
  })

  it('passwordHash никогда не попадает в тела ответов', async () => {
    const agent = request.agent(app)
    const email = uniqueEmail('leak')

    const created = await register(agent, email)
    expect(created.status).toBe(201)

    const loggedIn = await login(agent, email, PASSWORD)
    expect(loggedIn.status).toBe(200)

    const profile = await agent.get('/api/v1/profile')
    expect(profile.status).toBe(200)

    const stored = await prisma.user.findUnique({
      where: { email },
      select: { passwordHash: true },
    })
    const hash = stored?.passwordHash ?? ''

    for (const response of [created, loggedIn, profile]) {
      const body = JSON.stringify(response.body)
      expect(body).not.toContain(hash)
      expect(body).not.toContain('$argon2')
      expect(body.toLowerCase()).not.toContain('passwordhash')
    }
  })
})
