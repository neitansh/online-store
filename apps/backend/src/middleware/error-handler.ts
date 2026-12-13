import type { ErrorRequestHandler } from 'express'

import { normalizeError, serializeError } from '#/lib/errors'
import { sendError } from '#/lib/http'
import { getRequestContext } from '#/lib/request-context'
import { logger } from '#/lib/logger'

/**
 * Единственная точка преобразования исключений в HTTP-ответ.
 * Клиент получает безопасный конверт, внутренние детали остаются в логе.
 */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error)
    return
  }

  const appError = normalizeError(error)
  const requestId = String(res.locals['requestId'] ?? '')
  const route = req.route?.path ? `${req.baseUrl ?? ''}${req.route.path}` : null
  const log = getRequestContext()?.logger ?? logger
  const context = {
    requestId,
    method: req.method,
    route,
    statusCode: appError.status,
    errorCode: appError.code,
  }

  if (appError.status >= 500) {
    log.error({ ...context, err: serializeError(error) }, 'Request failed')
  } else if (appError.status >= 400) {
    log.warn(context, 'Request rejected')
  }

  sendError(res, appError)
}
