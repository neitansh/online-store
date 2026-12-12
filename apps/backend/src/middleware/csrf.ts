import { randomBytes, timingSafeEqual } from 'node:crypto'

import type { Request, RequestHandler, Response } from 'express'

import { env } from '#/config/env'
import { AppError } from '#/lib/app-error'

const CSRF_COOKIE_NAME = 'csrf_token'
const CSRF_HEADER_NAME = 'x-csrf-token'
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

function isAllowedOrigin(value: string): boolean {
  try {
    return new URL(value).origin === new URL(env.CORS_ORIGIN).origin
  } catch {
    return false
  }
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('base64url')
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

export function readCsrfCookie(req: Request): string | undefined {
  return parseCookies(req.headers.cookie)[CSRF_COOKIE_NAME]
}

export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next()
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
