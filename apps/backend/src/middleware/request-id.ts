import { randomUUID } from 'node:crypto'

import type { RequestHandler } from 'express'

import { logger as baseLogger } from '#/lib/logger'
import { requestContext } from '#/lib/request-context'

/**
 * Генерирует собственный requestId (входящий X-Request-ID не доверяем),
 * кладёт его в res.locals/req.id, AsyncLocalStorage и заголовок ответа.
 * Middleware должен выполняться до pino-http и любых обработчиков.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const id = randomUUID()
  const request = req as typeof req & { id: string }

  request.id = id
  res.locals['requestId'] = id
  res.setHeader('X-Request-ID', id)

  const requestLogger = baseLogger.child({ requestId: id })

  requestContext.run({ requestId: id, logger: requestLogger }, () => {
    next()
  })
}
