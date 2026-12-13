import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { findById } from '#/repositories/user.repository'
import type { RouteValidation } from '#/middleware/validate'

export const middleware: RequestHandler[] = [requireAuth]

export const validation: RouteValidation = { GET: {} }

export const GET: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const user = await findById(userId)

  if (!user) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Сессия недействительна, войдите заново')
  }

  sendSuccess(res, { user })
}
