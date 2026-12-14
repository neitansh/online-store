import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'

import { ApiClientError, type ApiClientErrorCode } from '@/lib/api-client-error'
import type { ApiEnvelope, ErrorCode } from '@/types/api'

export const API_BASE_URL = '/api/v1'
export const REQUEST_ID_HEADER = 'X-Request-ID'

const STATUS_ERROR_CODES: Record<number, ErrorCode> = {
  400: 'INVALID_JSON',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_SERVER_ERROR',
  503: 'SERVICE_UNAVAILABLE',
}

interface ErrorEnvelope {
  code: string
  message: string
  details: unknown
  requestId: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readRequestIdFromHeaders(headers: unknown): string | null {
  if (!isRecord(headers)) {
    return null
  }

  const value = headers[REQUEST_ID_HEADER] ?? headers[REQUEST_ID_HEADER.toLowerCase()]
  return typeof value === 'string' && value.length > 0 ? value : null
}

function readErrorEnvelope(payload: unknown): ErrorEnvelope | null {
  if (!isRecord(payload) || payload.success !== false || !isRecord(payload.error)) {
    return null
  }

  const { code, message, details } = payload.error
  if (typeof code !== 'string' || code.length === 0 || typeof message !== 'string') {
    return null
  }

  const meta = isRecord(payload.meta) ? payload.meta : null
  const requestId =
    meta && typeof meta.requestId === 'string' && meta.requestId.length > 0 ? meta.requestId : null

  return { code, message, details: details ?? null, requestId }
}

function resolveStatusErrorCode(status: number): ErrorCode {
  return STATUS_ERROR_CODES[status] ?? 'INTERNAL_SERVER_ERROR'
}

const DOMAIN_ERROR_CODES: readonly ErrorCode[] = [
  'CART_EMPTY',
  'OUT_OF_STOCK',
  'IDEMPOTENCY_CONFLICT',
  'INVALID_ORDER_STATUS',
  'CSRF_TOKEN_INVALID',
  'CSRF_ORIGIN_MISMATCH',
  'CSRF_CROSS_SITE',
]

const KNOWN_ERROR_CODES = new Set<string>([
  ...Object.values(STATUS_ERROR_CODES),
  ...DOMAIN_ERROR_CODES,
])

function resolveEnvelopeCode(code: string | undefined, status: number): ApiClientErrorCode {
  return code && KNOWN_ERROR_CODES.has(code) ? (code as ErrorCode) : resolveStatusErrorCode(status)
}

function isCanceledError(error: AxiosError): boolean {
  return axios.isCancel(error) || error.code === 'ERR_CANCELED'
}

function isTimeoutError(error: AxiosError): boolean {
  return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
}

function normalizeAxiosError(error: AxiosError): ApiClientError {
  if (isCanceledError(error)) {
    return new ApiClientError({
      status: null,
      code: 'CANCELED',
      message: 'Запрос отменён',
      requestId: null,
      details: null,
      cause: error,
      isCanceled: true,
    })
  }

  if (isTimeoutError(error)) {
    return new ApiClientError({
      status: null,
      code: 'TIMEOUT',
      message: `Сервер не ответил за ${error.config?.timeout ?? 0} мс`,
      requestId: readRequestIdFromHeaders(error.config?.headers),
      details: null,
      cause: error,
      isNetworkError: true,
    })
  }

  const response = error.response
  if (!response) {
    return new ApiClientError({
      status: null,
      code: 'NETWORK_ERROR',
      message: 'Не удалось соединиться с сервером',
      requestId: readRequestIdFromHeaders(error.config?.headers),
      details: null,
      cause: error,
      isNetworkError: true,
    })
  }

  const envelope = readErrorEnvelope(response.data)
  const headerRequestId = readRequestIdFromHeaders(response.headers)

  return new ApiClientError({
    status: response.status,
    code: resolveEnvelopeCode(envelope?.code, response.status),
    message: envelope?.message ?? `Запрос завершился со статусом ${response.status}`,
    requestId: envelope?.requestId ?? headerRequestId,
    details: envelope?.details ?? null,
    cause: error,
  })
}

export function toApiClientError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error
  }

  if (axios.isAxiosError(error)) {
    return normalizeAxiosError(error)
  }

  if (error instanceof Error) {
    return new ApiClientError({
      status: null,
      code: 'INVALID_RESPONSE',
      message: error.message,
      requestId: null,
      details: null,
      cause: error,
    })
  }

  return new ApiClientError({
    status: null,
    code: 'INVALID_RESPONSE',
    message: 'Неизвестная ошибка клиента API',
    requestId: null,
    details: null,
    cause: error,
  })
}

function invalidResponse(response: AxiosResponse, reason: string): ApiClientError {
  return new ApiClientError({
    status: response.status,
    code: 'INVALID_RESPONSE',
    message: `Ответ сервера не соответствует контракту API: ${reason}`,
    requestId: readRequestIdFromHeaders(response.headers),
    details: response.data,
  })
}

function validateEnvelope(response: AxiosResponse): AxiosResponse {
  const payload: unknown = response.data

  if (!isRecord(payload)) {
    throw invalidResponse(response, 'тело ответа не является объектом')
  }

  if (payload.success === false) {
    const envelope = readErrorEnvelope(payload)
    throw new ApiClientError({
      status: response.status,
      code: resolveEnvelopeCode(envelope?.code, response.status),
      message: envelope?.message ?? `Запрос завершился со статусом ${response.status}`,
      requestId: envelope?.requestId ?? readRequestIdFromHeaders(response.headers),
      details: envelope?.details ?? payload,
    })
  }

  if (payload.success !== true) {
    throw invalidResponse(response, 'поле success отсутствует или не boolean')
  }

  if (!('data' in payload)) {
    throw invalidResponse(response, 'поле data отсутствует')
  }

  if (payload.error !== null) {
    throw invalidResponse(response, 'поле error должно быть null при success: true')
  }

  const meta = payload.meta
  if (!isRecord(meta) || typeof meta.requestId !== 'string' || meta.requestId.length === 0) {
    throw invalidResponse(response, 'meta.requestId отсутствует')
  }

  return response
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
  xsrfCookieName: 'csrf_token',
  xsrfHeaderName: 'X-CSRF-Token',
  withXSRFToken: true,
})

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (!config.headers.has('Accept')) {
    config.headers.set('Accept', 'application/json')
  }

  return config
})

apiClient.interceptors.response.use(
  (response: AxiosResponse) => validateEnvelope(response),
  (error: unknown) => Promise.reject(toApiClientError(error)),
)

export async function apiRequest<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.request<ApiEnvelope<T>>(config)
  const envelope = response.data

  if (envelope.success !== true) {
    throw invalidResponse(response, 'успешный ответ помечен как ошибочный')
  }

  return envelope.data
}
