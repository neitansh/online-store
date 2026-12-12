import type { RequestHandler } from 'express'

import { AppError } from '#/lib/app-error'
import { requireAuth } from '#/middleware/require-auth'
import { findById } from '#/repositories/user.repository'

export const middleware: RequestHandler[] = [requireAuth]

export const GET: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHORIZED', 'Требуется авторизация')
  }

  const user = await findById(userId)

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Сессия недействительна, войдите заново')
  }

  res.status(200).json({ data: { user } })
}
