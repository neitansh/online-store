import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import session from 'express-session'
import connectPgSimple from 'connect-pg-simple'

import { env } from '#/config/env'
import { sessionPool } from '#/database/pool'
import { csrfProtection } from '#/middleware/csrf'
import { errorHandler } from '#/middleware/error-handler'
import { notFoundHandler } from '#/middleware/not-found'
import { requestLogger } from '#/middleware/request-logger'
import { createApiRouter } from '#/routes/index'

const PgStore = connectPgSimple(session)

function cors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin

  if (origin && origin === env.CORS_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token')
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

  app.use(requestLogger)
  app.use(cors)
  app.use(express.json({ limit: '100kb' }))

  app.use(
    session({
      store: new PgStore({
        pool: sessionPool,
        tableName: 'session',
        createTableIfMissing: false,
        ttl: env.SESSION_TTL_HOURS * 60 * 60,
      }),
      name: env.SESSION_COOKIE_NAME,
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

  app.use(csrfProtection)
  app.use('/api', await createApiRouter())
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
