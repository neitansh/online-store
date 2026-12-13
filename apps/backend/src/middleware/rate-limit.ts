import { ipKeyGenerator, rateLimit, type RateLimitRequestHandler, type Store } from 'express-rate-limit'

import { env } from '#/config/env'
import { AppError } from '#/lib/errors'
import { sendError } from '#/lib/http'
import { PostgresRateLimitStore } from '#/lib/rate-limit-store'

export interface LimiterOptions {
  windowMs: number
  limit: number
  prefix: string
  store?: Store
  skipHealth?: boolean
}

function rateLimitedHandler(_req: unknown, res: Parameters<typeof sendError>[0]): void {
  sendError(res, new AppError(429, 'RATE_LIMITED', 'Слишком много запросов. Попробуйте позже.'))
}

export function createRateLimiter(options: LimiterOptions): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: options.store ?? new PostgresRateLimitStore(options.windowMs),
    keyGenerator: (req) => `${options.prefix}:${ipKeyGenerator(req.ip ?? 'unknown')}`,
    skip: options.skipHealth
      ? (req) => {
          const path = req.originalUrl.split('?')[0] ?? ''
          return path === '/api/v1/health' || path.endsWith('/health')
        }
      : undefined,
    handler: rateLimitedHandler,
  })
}

export interface ApiRateLimiters {
  general: RateLimitRequestHandler
  auth: RateLimitRequestHandler
}

export function createApiRateLimiters(): ApiRateLimiters {
  return {
    general: createRateLimiter({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      limit: env.RATE_LIMIT_MAX,
      prefix: 'general',
      skipHealth: true,
    }),
    auth: createRateLimiter({
      windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
      limit: env.AUTH_RATE_LIMIT_MAX,
      prefix: 'auth',
    }),
  }
}
