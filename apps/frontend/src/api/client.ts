export interface ApiErrorBody {
  code: string
  message: string
  details?: unknown
}

export interface ApiSuccessEnvelope<T> {
  data: T
}

export interface ApiErrorEnvelope {
  error: ApiErrorBody
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

const DEFAULT_BASE_URL = '/api'

function resolveBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL
  return typeof configured === 'string' && configured.length > 0 ? configured : DEFAULT_BASE_URL
}

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path
  }

  const base = resolveBaseUrl().replace(/\/+$/, '')
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${base}${suffix}`
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const { error } = value as { error?: unknown }
  if (typeof error !== 'object' || error === null) {
    return false
  }

  const body = error as Partial<ApiErrorBody>
  return typeof body.code === 'string' && typeof body.message === 'string'
}

function isSuccessEnvelope(value: unknown): value is ApiSuccessEnvelope<unknown> {
  return typeof value === 'object' && value !== null && 'data' in value
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function parseBody(raw: string): unknown {
  if (raw.trim().length === 0) {
    return null
  }

  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers, signal } = options

  const requestHeaders = new Headers()
  requestHeaders.set('Accept', 'application/json')
  requestHeaders.set('Content-Type', 'application/json')

  for (const [key, value] of Object.entries(headers ?? {})) {
    requestHeaders.set(key, value)
  }

  let response: Response
  try {
    response = await fetch(buildUrl(path), {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      signal,
    })
  } catch (error) {
    if (isAbortError(error)) {
      throw error
    }

    const reason = error instanceof Error ? error.message : 'Unknown network failure'
    throw new ApiError(0, 'NETWORK_ERROR', `Не удалось соединиться с сервером: ${reason}`)
  }

  let raw: string
  try {
    raw = await response.text()
  } catch (error) {
    if (isAbortError(error)) {
      throw error
    }

    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'Не удалось прочитать ответ сервера',
      error,
    )
  }

  const payload = parseBody(raw)

  if (isErrorEnvelope(payload)) {
    throw new ApiError(
      response.status,
      payload.error.code,
      payload.error.message,
      payload.error.details,
    )
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      `HTTP_${response.status}`,
      response.statusText || `Запрос завершился со статусом ${response.status}`,
    )
  }

  if (!isSuccessEnvelope(payload)) {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'Ответ сервера не соответствует контракту API',
      payload,
    )
  }

  return payload.data as T
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error
  }

  if (error instanceof Error) {
    return new ApiError(0, 'UNKNOWN_ERROR', error.message, error)
  }

  return new ApiError(0, 'UNKNOWN_ERROR', 'Неизвестная ошибка')
}
