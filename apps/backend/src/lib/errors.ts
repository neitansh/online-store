import { ZodError } from 'zod'

export type ErrorCode =
  | 'INVALID_JSON'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'INTERNAL_SERVER_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'CART_EMPTY'
  | 'OUT_OF_STOCK'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVALID_ORDER_STATUS'
  | 'CSRF_TOKEN_INVALID'
  | 'CSRF_ORIGIN_MISMATCH'
  | 'CSRF_CROSS_SITE'

export interface AppErrorOptions {
  status: number
  code: ErrorCode
  message: string
  details?: unknown
  cause?: unknown
}

/**
 * Единая бизнес-ошибка: сервисы и middleware не формируют HTTP-ответ,
 * а сообщают статус, стабильный код и безопасные детали.
 */
export class AppError extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly details: unknown

  constructor(status: number, code: ErrorCode, message: string, details?: unknown, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'AppError'
    this.status = status
    this.code = code
    this.details = details ?? null
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasType(error: unknown, type: string): boolean {
  return isRecord(error) && error['type'] === type
}

function validationDetails(error: ZodError): Record<string, string[]> {
  const result: Record<string, string[]> = {}

  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? issue.path.join('.') : '_root'
    result[field] ??= []
    result[field].push(issue.message)
  }

  return result
}

function isDatabaseUnreachable(error: unknown): boolean {
  if (!isRecord(error) || !isRecord(error['meta'])) {
    return false
  }

  const driverError = error['meta']['driverAdapterError']
  if (!isRecord(driverError) || !isRecord(driverError['cause'])) {
    return false
  }

  return driverError['cause']['kind'] === 'DatabaseNotReachable'
}

function prismaCode(error: unknown): string | undefined {
  if (!isRecord(error)) {
    return undefined
  }

  const code = error['code']
  return typeof code === 'string' && /^P\d{4}$/.test(code) ? code : undefined
}

/**
 * Нормализует любые исключения Express/body-parser/Zod/Prisma
 * в безопасную AppError с корректным HTTP-статусом.
 */
export function normalizeError(error: unknown): AppError {
  if (isAppError(error)) {
    return error
  }

  if (error instanceof ZodError) {
    return new AppError(
      422,
      'VALIDATION_ERROR',
      'Некорректные входные данные',
      validationDetails(error),
      error,
    )
  }

  if (hasType(error, 'entity.parse.failed')) {
    return new AppError(400, 'INVALID_JSON', 'Некорректный JSON в теле запроса', null, error)
  }

  if (hasType(error, 'entity.too.large')) {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Тело запроса слишком велико', null, error)
  }

  if (hasType(error, 'charset.unsupported') || hasType(error, 'encoding.unsupported')) {
    return new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Неподдерживаемый Content-Type',
      null,
      error,
    )
  }

  const rawCode = isRecord(error) && typeof error['code'] === 'string' ? error['code'] : undefined

  if (
    rawCode &&
    ['P1000', 'P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH'].includes(rawCode)
  ) {
    return new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'База данных временно недоступна',
      null,
      error,
    )
  }

  const code = prismaCode(error)

  if (code === 'P2010' && isDatabaseUnreachable(error)) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'База данных временно недоступна', null, error)
  }

  if (code) {
    if (code === 'P2002') {
      return new AppError(409, 'CONFLICT', 'Ресурс с такими данными уже существует', null, error)
    }

    if (code === 'P2003') {
      return new AppError(409, 'CONFLICT', 'Операция нарушает связанные данные', null, error)
    }

    if (code === 'P2025') {
      return new AppError(404, 'NOT_FOUND', 'Запись не найдена', null, error)
    }

    if (['P2000', 'P2004', 'P2005', 'P2006', 'P2011', 'P2012', 'P2013', 'P2014', 'P2019', 'P2020', 'P2023'].includes(code)) {
      return new AppError(409, 'CONFLICT', 'Операция нарушает ограничения данных', null, error)
    }

    return new AppError(
      500,
      'INTERNAL_SERVER_ERROR',
      'Внутренняя ошибка сервера',
      null,
      error,
    )
  }

  if (isRecord(error)) {
    const status = typeof error['status'] === 'number' ? error['status'] : undefined

    if (status === 400) {
      return new AppError(400, 'INVALID_JSON', 'Некорректный запрос', null, error)
    }

    if (status === 401) {
      return new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация', null, error)
    }

    if (status === 403) {
      return new AppError(403, 'FORBIDDEN', 'Недостаточно прав', null, error)
    }

    if (status === 404) {
      return new AppError(404, 'NOT_FOUND', 'Ресурс не найден', null, error)
    }

    if (status === 405) {
      return new AppError(405, 'METHOD_NOT_ALLOWED', 'Метод не поддерживается', null, error)
    }

    if (status === 413) {
      return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Тело запроса слишком велико', null, error)
    }

    if (status === 415) {
      return new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Неподдерживаемый Content-Type', null, error)
    }

    if (status === 429) {
      return new AppError(429, 'RATE_LIMITED', 'Слишком много запросов', null, error)
    }
  }

  return new AppError(
    500,
    'INTERNAL_SERVER_ERROR',
    'Внутренняя ошибка сервера',
    null,
    error,
  )
}

const SECRET_PATTERN =
  /((?:password|passwd|secret|token|authorization|cookie|session|api[_-]?key|database_url)[^:=\s]{0,20}[:=]\s*)([^,;\s"'}]+)/gi

function redactText(value: string): string {
  return value
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, '[REDACTED_DATABASE_URL]')
    .replace(SECRET_PATTERN, '$1[REDACTED]')
}

/**
 * Безопасное представление ошибки для внутреннего лога.
 * Причина (cause) намеренно не сериализуется: она может содержать
 * SQL, подключение к БД или пользовательские секреты.
 */
export function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: redactText(error.message),
      stack: error.stack ? redactText(error.stack) : null,
    }
  }

  return {
    name: typeof error,
    message: redactText(String(error)),
    stack: null,
  }
}
