import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'Маршрут не найден'))
}
