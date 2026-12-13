import type { Request, RequestHandler } from 'express'
import type { z } from 'zod'

/**
 * Источники пользовательского ввода, которые endpoint обязан объявить.
 * Пустой объект `{}` — явная конфигурация для метода без пользовательского ввода.
 */
export interface ValidationSchemas {
  body?: z.ZodType
  query?: z.ZodType
  params?: z.ZodType
  headers?: z.ZodObject
}

export interface ValidatedInput {
  body?: unknown
  query?: unknown
  params?: unknown
  headers?: unknown
}

/** Контракт экспорта `validation` в endpoint-файле: схемы по HTTP-методам. */
export type RouteValidation = Record<string, ValidationSchemas>

export const VALIDATION_MARKER = Symbol.for('online-store.validation')

/**
 * Для headers передаём только те ключи, которые объявила схема: HTTP-запрос
 * всегда содержит десятки служебных заголовков (host, user-agent, accept),
 * и строгая схема не должна отклонять endpoint из-за них.
 */
function pickHeaderInput(req: Request, schema: z.ZodObject): Record<string, unknown> {
  const input: Record<string, unknown> = {}

  for (const key of Object.keys(schema.shape)) {
    input[key] = req.headers[key.toLowerCase()]
  }

  return input
}

/**
 * Единый middleware валидации: парсит body/query/params/headers и кладёт
 * результат в `req.validated`. Ошибки Zod уходят в общий error handler
 * (422 VALIDATION_ERROR), контроллер при ошибке не вызывается.
 */
export function createValidationMiddleware(schemas: ValidationSchemas): RequestHandler {
  const middleware: RequestHandler = (req, _res, next) => {
    try {
      const validated: ValidatedInput = {}

      if (schemas.body) {
        validated.body = schemas.body.parse(req.body)
      }

      if (schemas.query) {
        validated.query = schemas.query.parse(req.query)
      }

      if (schemas.params) {
        validated.params = schemas.params.parse(req.params)
      }

      if (schemas.headers) {
        validated.headers = schemas.headers.parse(pickHeaderInput(req, schemas.headers))
      }

      req.validated = validated
      next()
    } catch (error) {
      next(error)
    }
  }

  Object.defineProperty(middleware, VALIDATION_MARKER, { value: schemas })
  return middleware
}

export function isValidationMiddleware(handler: unknown): boolean {
  return typeof handler === 'function' && VALIDATION_MARKER in handler
}

export function validationSchemasOf(handler: RequestHandler): ValidationSchemas | undefined {
  return (handler as unknown as Record<symbol, ValidationSchemas>)[VALIDATION_MARKER]
}

function read<T>(value: unknown, part: string): T {
  if (value === undefined) {
    throw new Error(`Данные ${part} не прошли валидацию: в маршруте нет схемы для этого источника`)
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

export function validatedHeaders<T>(req: Request): T {
  return read<T>(req.validated.headers, 'headers')
}
