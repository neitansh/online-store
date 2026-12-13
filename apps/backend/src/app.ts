import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import session from 'express-session'
import connectPgSimple from 'connect-pg-simple'
import { pinoHttp } from 'pino-http'

import { env, isProduction, sessionCookieName } from '#/config/env'
import { sessionPool } from '#/database/pool'
import { logger } from '#/lib/logger'
import { csrfProtection } from '#/middleware/csrf'
import { errorHandler } from '#/middleware/error-handler'
import { notFoundHandler } from '#/middleware/not-found'
import { createApiRateLimiters } from '#/middleware/rate-limit'
import { requireJsonContentType } from '#/middleware/require-json-content-type'
import { requestId } from '#/middleware/request-id'
import { createSessionTimeoutMiddleware } from '#/middleware/session-timeout'
import { createApiRouter } from '#/routes/index'

const PgStore = connectPgSimple(session)

function cors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin

  if (origin && origin === env.CORS_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Request-ID, Idempotency-Key')
    res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID')
    res.setHeader('Access-Control-Max-Age', '600')
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }

  next()
}

export async function createApp(): Promise<Express> {
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false)
  // JSON экранирует <, >, & в ответах: даже если данные попадут в HTML-контекст,
  // тег не соберётся. Стоимость — только на сериализацию.
  app.set('json escape', true)

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.COOKIE_SECURE ? { maxAge: 15_552_000, includeSubDomains: true } : false,
    }),
  )

  if (isProduction && !env.COOKIE_SECURE) {
    logger.warn(
      'COOKIE_SECURE=false в production: cookie сессии будет передаваться по HTTP. Включите TLS и COOKIE_SECURE=true.',
    )
  }

  if (isProduction && !env.TRUST_PROXY) {
    logger.warn(
      'TRUST_PROXY=false в production за reverse proxy: req.ip будет адресом прокси, лимиты и логи потеряют реальный IP клиента.',
    )
  }

  // requestId до логгера: все записи и ответы используют один и тот же ID.
  app.use(requestId)
  app.use(
    pinoHttp({
      logger,
      quietReqLogger: true,
      genReqId: (req: IncomingMessage) =>
        (req as IncomingMessage & { id?: string }).id ?? randomUUID(),
      serializers: {
        req(req: IncomingMessage) {
          const request = req as IncomingMessage & {
            route?: { path?: string }
            baseUrl?: string
          }
          const route = request.route?.path
            ? `${request.baseUrl ?? ''}${request.route.path}`
            : null

          return {
            method: req.method,
            url: req.url?.split('?')[0] ?? '',
            route,
          }
        },
        res(res: { statusCode: number }) {
          return { statusCode: res.statusCode }
        },
      },
      customLogLevel: (_req, res, error) => {
        if (error || res.statusCode >= 500) {
          return 'error'
        }

        return res.statusCode >= 400 ? 'warn' : 'info'
      },
    }),
  )

  app.use(cors)
  app.use(requireJsonContentType)
  app.use(express.json({ limit: env.BODY_LIMIT, type: ['application/json', 'application/*+json'] }))

  if (env.RATE_LIMIT_ENABLED) {
    const limiters = createApiRateLimiters()

    app.use('/api/v1/auth/login', limiters.auth)
    app.use('/api/v1/auth/register', limiters.auth)
    app.use('/api/v1', limiters.general)
  }

  // no-store до сессий и CSRF: 401/403 тоже не должны кэшироваться прокси.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Pragma', 'no-cache')
    next()
  })

  app.use(
    session({
      store: new PgStore({
        pool: sessionPool,
        tableName: 'session',
        createTableIfMissing: false,
        ttl: env.SESSION_TTL_HOURS * 60 * 60,
      }),
      name: sessionCookieName,
      secret: env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
        path: '/',
      },
    }),
  )

  app.use(
    createSessionTimeoutMiddleware({
      idleMs: env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000,
      absoluteMs: env.SESSION_ABSOLUTE_TIMEOUT_HOURS * 3_600_000,
    }),
  )

  app.use(csrfProtection)
  app.use('/api', await createApiRouter())

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
