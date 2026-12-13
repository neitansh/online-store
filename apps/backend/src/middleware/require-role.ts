import type { RequestHandler } from 'express'

import type { UserRole } from '../generated/prisma/enums.ts'
import { AppError } from '#/lib/app-error'

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация'))
      return
    }

    if (!roles.includes(req.user.role as UserRole)) {
      next(new AppError(403, 'FORBIDDEN', 'Недостаточно прав'))
      return
    }

    next()
  }
}
