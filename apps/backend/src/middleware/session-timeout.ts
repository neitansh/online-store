import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { clearSessionCookie, destroySession } from '#/lib/session'
import { logger } from '#/lib/logger'

export interface SessionTimeoutOptions {
  idleMs: number
  absoluteMs: number
}

/**
 * Серверные idle/absolute таймауты: cookie maxAge — не единственная защита.
 * Истёкшая сессия уничтожается в store, cookie очищается, клиент получает 401.
 */
export function createSessionTimeoutMiddleware(options: SessionTimeoutOptions): RequestHandler {
  return async (req, res, next) => {
    if (!req.session.userId) {
      next()
      return
    }

    const now = Date.now()
    const createdAt = req.session.createdAt ?? now
    const lastSeenAt = req.session.lastSeenAt ?? createdAt
    const expired =
      now - createdAt > options.absoluteMs || now - lastSeenAt > options.idleMs

    if (expired) {
      try {
        await destroySession(req)
      } catch (error) {
        logger.warn({ err: error }, 'Не удалось уничтожить истёкшую сессию')
      }

      clearSessionCookie(res)
      next(new AppError(401, 'UNAUTHENTICATED', 'Сессия истекла, войдите заново'))
      return
    }

    req.session.createdAt = createdAt
    req.session.lastSeenAt = now
    next()
  }
}
