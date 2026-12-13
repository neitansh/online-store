import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import type { AuthenticatedUser } from '#/models/user'
import { clearSessionCookie, destroySession } from '#/lib/session'
import { logger } from '#/lib/logger'
import { findSessionUser } from '#/repositories/user.repository'

export const requireAuth: RequestHandler = async (req, res, next) => {
  const userId = req.session.userId

  if (!userId) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация'))
    return
  }

  const user = await findSessionUser(userId)

  if (!user || user.isBlocked) {
    try {
      await destroySession(req)
    } catch (error) {
      logger.warn({ err: error }, 'Не удалось уничтожить сессию заблокированного пользователя')
    }

    clearSessionCookie(res)
    next(new AppError(401, 'UNAUTHENTICATED', 'Сессия недействительна, войдите заново'))
    return
  }

  const authenticatedUser: AuthenticatedUser = {
    id: user.id,
    role: user.role,
  }

  req.user = authenticatedUser
  next()
}
