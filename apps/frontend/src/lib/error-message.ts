import { toApiClientError } from '@/lib/api-client'

export interface UiError {
  message: string
  code: string
  requestId: string | null
  status: number | null
  isServer: boolean
}

const SERVER_MESSAGE = 'Сервис временно недоступен. Повторите попытку позже.'

/**
 * Сообщения 5xx содержат внутренние детали, поэтому наружу отдаём безопасный
 * текст и requestId — по нему обращение ищется в логах.
 */
export function describeError(caught: unknown): UiError {
  const error = toApiClientError(caught)
  const isServer =
    error.code === 'INTERNAL_SERVER_ERROR' ||
    error.code === 'SERVICE_UNAVAILABLE' ||
    (error.status !== null && error.status >= 500)

  return {
    message: isServer ? SERVER_MESSAGE : error.message,
    code: error.code,
    requestId: error.requestId,
    status: error.status,
    isServer,
  }
}
