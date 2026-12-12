import type { Request, RequestHandler } from 'express'
import type { ZodType } from 'zod'

export interface ValidationSchemas {
  body?: ZodType
  query?: ZodType
  params?: ZodType
}

/**
 * Валидирует и приводит входные данные Zod-схемами.
 * Результат кладётся в `req.validated` — в Express 5 `req.query` и `req.params`
 * доступны только для чтения (геттеры), поэтому мутировать их нельзя.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const validated: Request['validated'] = {}

    if (schemas.body) {
      validated.body = schemas.body.parse(req.body)
    }

    if (schemas.query) {
      validated.query = schemas.query.parse(req.query)
    }

    if (schemas.params) {
      validated.params = schemas.params.parse(req.params)
    }

    req.validated = validated
    next()
  }
}

function read<T>(value: unknown, part: string): T {
  if (value === undefined) {
    throw new Error(`Данные ${part} не прошли валидацию: отсутствует validate() в маршруте`)
  }

  return value as T
}

export function validatedBody<T>(req: Request): T {
  return read<T>(req.validated.body, 'body')
}

export function validatedQuery<T>(req: Request): T {
  return read<T>(req.validated.query, 'query')
}

export function validatedParams<T>(req: Request): T {
  return read<T>(req.validated.params, 'params')
}
