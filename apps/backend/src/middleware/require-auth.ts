import type { RequestHandler } from 'express'

import type { UserRole } from '../generated/prisma/enums.ts'
import type { AuthenticatedUser } from '#/models/user'
import { AppError } from '#/lib/app-error'

export const requireAuth: RequestHandler = (req, _res, next) => {
  const userId = req.session.userId

  if (!userId) {
    next(new AppError(401, 'UNAUTHORIZED', 'Требуется авторизация'))
    return
  }

  const user: AuthenticatedUser = {
    id: userId,
    role: (req.session.role ?? 'USER') as UserRole,
  }

  req.user = user
  next()
}
