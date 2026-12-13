import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH'])

function hasBody(req: Parameters<RequestHandler>[0]): boolean {
  const length = req.headers['content-length']
  return (typeof length === 'string' && Number(length) > 0) || req.headers['transfer-encoding'] !== undefined
}

function isJsonContentType(value: string | undefined): boolean {
  if (!value) {
    return false
  }

  const type = value.split(';')[0]?.trim().toLowerCase() ?? ''
  return type === 'application/json' || type.endsWith('+json')
}

/**
 * JSON-only guard для методов с телом. Не трогает GET/HEAD и bodyless POST,
 * чтобы не ломать logout и другие запросы без тела.
 */
export const requireJsonContentType: RequestHandler = (req, _res, next) => {
  if (!BODY_METHODS.has(req.method) || !hasBody(req)) {
    next()
    return
  }

  if (!isJsonContentType(req.headers['content-type'])) {
    next(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Неподдерживаемый Content-Type'))
    return
  }

  next()
}
