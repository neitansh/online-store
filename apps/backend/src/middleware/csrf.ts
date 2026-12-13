import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

import type { Request, RequestHandler, Response } from 'express'

import { env } from '#/config/env'
import { AppError } from '#/lib/app-error'

const CSRF_COOKIE_NAME = 'csrf_token'
const CSRF_HEADER_NAME = 'x-csrf-token'
const CSRF_TOKEN_SEPARATOR = '.'
const CSRF_NONCE_BYTES = 32
const CSRF_NONCE_PATTERN = /^[A-Za-z0-9_-]{43}$/
const CSRF_SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{43}$/
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) {
    return {}
  }

  const result: Record<string, string> = {}

  for (const part of header.split(';')) {
    const separator = part.indexOf('=')

    if (separator === -1) {
      continue
    }

    const name = part.slice(0, separator).trim()
    const rawValue = part.slice(separator + 1).trim()

    if (!name) {
      continue
    }

    try {
      result[name] = decodeURIComponent(rawValue)
    } catch {
      result[name] = rawValue
    }
  }

  return result
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)

  if (leftBuffer.length !== rightBuffer.length) {
    return false
  }

  return timingSafeEqual(leftBuffer, rightBuffer)
}

function signNonce(nonce: string): string {
  return createHmac('sha256', env.SESSION_SECRET).update(nonce).digest('base64url')
}

/**
 * Токен подписан SESSION_SECRET, поэтому подделать cookie без знания секрета
 * нельзя: случайного nonce недостаточно, нужна валидная HMAC-подпись.
 */
function buildToken(nonce: string): string {
  return `${nonce}${CSRF_TOKEN_SEPARATOR}${signNonce(nonce)}`
}

function isTokenValid(token: string): boolean {
  const separator = token.indexOf(CSRF_TOKEN_SEPARATOR)

  if (separator === -1 || token.indexOf(CSRF_TOKEN_SEPARATOR, separator + 1) !== -1) {
    return false
  }

  const nonce = token.slice(0, separator)
  const signature = token.slice(separator + 1)

  if (!CSRF_NONCE_PATTERN.test(nonce) || !CSRF_SIGNATURE_PATTERN.test(signature)) {
    return false
  }

  return safeEqual(signature, signNonce(nonce))
}

function isAllowedOrigin(value: string): boolean {
  try {
    return new URL(value).origin === new URL(env.CORS_ORIGIN).origin
  } catch {
    return false
  }
}

export function generateCsrfToken(): string {
  return buildToken(randomBytes(CSRF_NONCE_BYTES).toString('base64url'))
}

export function setCsrfCookie(res: Response, token: string): void {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
  })
}

/**
 * Возвращает cookie только при валидной подписи. Endpoint выпуска токена
 * переиспользует значение cookie, поэтому подделанное значение должно
 * выглядеть как отсутствие токена — тогда клиент получит свежий подписанный.
 */
export function readCsrfCookie(req: Request): string | undefined {
  const token = parseCookies(req.headers.cookie)[CSRF_COOKIE_NAME]

  if (!token || !isTokenValid(token)) {
    return undefined
  }

  return token
}

export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next()
    return
  }

  if ((req.get('sec-fetch-site') ?? '').trim().toLowerCase() === 'cross-site') {
    next(new AppError(403, 'CSRF_CROSS_SITE', 'Запрос с чужого сайта отклонён'))
    return
  }

  const origin = req.get('origin') ?? req.get('referer')

  if (origin && !isAllowedOrigin(origin)) {
    next(new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Недопустимый источник запроса'))
    return
  }

  const cookieToken = readCsrfCookie(req)
  const headerToken = req.get(CSRF_HEADER_NAME)

  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    next(new AppError(403, 'CSRF_TOKEN_INVALID', 'Отсутствует или неверный CSRF-токен'))
    return
  }

  next()
}
