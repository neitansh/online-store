import { createHmac } from 'node:crypto'

import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { env } from '#/config/env'
import { csrfProtection, generateCsrfToken } from '#/middleware/csrf'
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

function splitToken(token: string): { nonce: string; signature: string } {
  const separator = token.indexOf('.')
  return { nonce: token.slice(0, separator), signature: token.slice(separator + 1) }
}

function flipLastCharacter(value: string): string {
  const last = value.slice(-1)
  const replacement = last === 'A' ? 'B' : 'A'
  return `${value.slice(0, -1)}${replacement}`
}

function signWith(secret: string, nonce: string): string {
  return createHmac('sha256', secret).update(nonce).digest('base64url')
}

async function postWithToken(cookieToken: string | null, headerToken: string | null) {
  const pending = request(app).post('/unsafe')

  if (cookieToken !== null) {
    pending.set('Cookie', `csrf_token=${cookieToken}`)
  }

  if (headerToken !== null) {
    pending.set('X-CSRF-Token', headerToken)
  }

  return pending.send({})
}

describe('CSRF-защита: подписанный double-submit', () => {
  it('выпускает токен формата <nonce>.<hmac> с валидной подписью', () => {
    const token = generateCsrfToken()
    const { nonce, signature } = splitToken(token)

    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(signature).toBe(signWith(env.SESSION_SECRET, nonce))
  })

  it('пропускает GET/HEAD/OPTIONS без токена', async () => {
    const get = await request(app).get('/safe')
    expect(get.status).toBe(200)
    expect(get.body.data.ok).toBe(true)

    const head = await request(app).head('/safe')
    expect(head.status).toBe(200)

    const options = await request(app).options('/safe')
    expect(options.status).toBeLessThan(400)
  })

  it('пропускает POST с валидным подписанным токеном в cookie и заголовке', async () => {
    const token = generateCsrfToken()
    const response = await postWithToken(token, token)

    expect(response.status).toBe(200)
    expect(response.body.data.ok).toBe(true)
  })

  it('пропускает POST, когда токен переиспользован из выданной cookie', async () => {
    const token = generateCsrfToken()
    const response = await request(app)
      .post('/unsafe')
      .set('Cookie', `csrf_token=${encodeURIComponent(token)}`)
      .set('X-CSRF-Token', token)
      .send({})

    expect(response.status).toBe(200)
  })

  it('отклоняет POST без токена', async () => {
    const response = await postWithToken(null, null)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST с несогласованными cookie и заголовком', async () => {
    const response = await postWithToken(generateCsrfToken(), generateCsrfToken())

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST с подделанной подписью', async () => {
    const token = generateCsrfToken()
    const { nonce, signature } = splitToken(token)
    const forged = `${nonce}.${flipLastCharacter(signature)}`

    const response = await postWithToken(forged, forged)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST с подписью, созданной другим секретом', async () => {
    const { nonce } = splitToken(generateCsrfToken())
    const forged = `${nonce}.${signWith('another-secret-value-with-enough-length', nonce)}`

    const response = await postWithToken(forged, forged)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST с чужим nonce при валидной подписи другого токена', async () => {
    const first = splitToken(generateCsrfToken())
    const second = splitToken(generateCsrfToken())
    const forged = `${second.nonce}.${first.signature}`

    const response = await postWithToken(forged, forged)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST с неподписанным токеном старого формата', async () => {
    const response = await postWithToken('abc', 'abc')

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('отклоняет POST с чужим Origin даже при валидном токене', async () => {
    const token = generateCsrfToken()
    const response = await request(app)
      .post('/unsafe')
      .set('Origin', 'http://evil.example')
      .set('Cookie', `csrf_token=${token}`)
      .set('X-CSRF-Token', token)
      .send({})

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_ORIGIN_MISMATCH')
  })

  it('пропускает POST с разрешённым Origin', async () => {
    const token = generateCsrfToken()
    const response = await request(app)
      .post('/unsafe')
      .set('Origin', new URL(env.CORS_ORIGIN).origin)
      .set('Cookie', `csrf_token=${token}`)
      .set('X-CSRF-Token', token)
      .send({})

    expect(response.status).toBe(200)
  })

  it('отклоняет POST с Sec-Fetch-Site: cross-site при валидном токене', async () => {
    const token = generateCsrfToken()
    const response = await request(app)
      .post('/unsafe')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('Origin', new URL(env.CORS_ORIGIN).origin)
      .set('Cookie', `csrf_token=${token}`)
      .set('X-CSRF-Token', token)
      .send({})

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_CROSS_SITE')
  })

  it('пропускает POST с Sec-Fetch-Site: same-origin при валидном токене', async () => {
    const token = generateCsrfToken()
    const response = await request(app)
      .post('/unsafe')
      .set('Sec-Fetch-Site', 'same-origin')
      .set('Cookie', `csrf_token=${token}`)
      .set('X-CSRF-Token', token)
      .send({})

    expect(response.status).toBe(200)
  })
})
