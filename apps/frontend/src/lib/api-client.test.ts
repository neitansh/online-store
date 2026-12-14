import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse } from 'axios'
import { afterEach, describe, expect, it } from 'vitest'

import { apiClient, apiRequest, API_BASE_URL, toApiClientError } from '@/lib/api-client'
import { ApiClientError } from '@/lib/api-client-error'
import type { ApiMeta } from '@/types/api'

const originalAdapter = apiClient.defaults.adapter

const meta: ApiMeta = {
  requestId: 'req-1',
  timestamp: '2026-01-01T00:00:00.000Z',
  pagination: null,
}

function successEnvelope<T>(data: T, overrides: Partial<ApiMeta> = {}) {
  return {
    success: true as const,
    data,
    error: null,
    meta: { ...meta, ...overrides },
  }
}

function errorEnvelope(code: string, message: string, details: unknown = null) {
  return {
    success: false as const,
    data: null,
    error: { code, message, details },
    meta,
  }
}

function jsonHeaders(extra: Record<string, string> = {}) {
  return new AxiosHeaders({ 'content-type': 'application/json', ...extra })
}

function adapterFor(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): AxiosAdapter {
  return async (config) => {
    const response: AxiosResponse = {
      data: body,
      status,
      statusText: String(status),
      headers: jsonHeaders(headers),
      config,
    }

    if (status >= 200 && status < 300) {
      return response
    }

    throw new AxiosError(
      `Request failed with status code ${status}`,
      AxiosError.ERR_BAD_RESPONSE,
      config,
      null,
      response,
    )
  }
}

function useAdapter(adapter: AxiosAdapter): void {
  apiClient.defaults.adapter = adapter
}

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
})

async function captureError(promise: Promise<unknown>): Promise<ApiClientError> {
  try {
    await promise
  } catch (error) {
    if (!(error instanceof ApiClientError)) {
      throw new Error(`Ожидался ApiClientError, получено: ${String(error)}`, { cause: error })
    }
    return error
  }

  throw new Error('Ожидалась ошибка, но запрос завершился успешно')
}

describe('apiClient', () => {
  it('настроен на /api/v1, cookie-сессию, CSRF double-submit и таймаут 10 с', () => {
    expect(apiClient.defaults.baseURL).toBe(API_BASE_URL)
    expect(apiClient.defaults.baseURL).toBe('/api/v1')
    expect(apiClient.defaults.withCredentials).toBe(true)
    expect(apiClient.defaults.timeout).toBe(10_000)
    expect(apiClient.defaults.xsrfCookieName).toBe('csrf_token')
    expect(apiClient.defaults.xsrfHeaderName).toBe('X-CSRF-Token')
    expect(apiClient.defaults.withXSRFToken).toBe(true)
  })

  it('регистрирует интерсепторы один раз и не дублирует их между запросами', async () => {
    useAdapter(adapterFor(200, successEnvelope([{ id: 'p1' }])))

    await apiRequest({ url: '/products' })
    await apiRequest({ url: '/products' })

    const importedAgain = await import('@/lib/api-client')

    expect(importedAgain.apiClient).toBe(apiClient)
    expect(importedAgain.apiRequest).toBe(apiRequest)
    expect(apiClient.interceptors.request.handlers?.length).toBe(1)
    expect(apiClient.interceptors.response.handlers?.length).toBe(1)
  })
})

describe('apiRequest', () => {
  it('возвращает data из успешного конверта и не добавляет Accept повторно', async () => {
    let seenAccept: string | null | undefined
    const adapter = adapterFor(200, successEnvelope({ items: [], total: 0 }))
    useAdapter(async (config) => {
      seenAccept = config.headers.get('Accept')?.toString()
      return adapter(config)
    })

    const result = await apiRequest<{ items: unknown[]; total: number }>({ url: '/products' })

    expect(result).toEqual({ items: [], total: 0 })
    expect(seenAccept).toBe('application/json')
  })

  it('прокидывает AbortSignal и не подменяет отмену ошибкой сети', async () => {
    const controller = new AbortController()
    controller.abort()
    let adapterCalled = false
    useAdapter(async (config) => {
      adapterCalled = true
      return adapterFor(200, successEnvelope({ ok: true }))(config)
    })

    const error = await captureError(apiRequest({ url: '/health', signal: controller.signal }))

    expect(error.isCanceled).toBe(true)
    expect(error.code).toBe('CANCELED')
    expect(error.isNetworkError).toBe(false)
    expect(adapterCalled).toBe(false)
  })

  it('нормализует 401 в UNAUTHENTICATED с requestId', async () => {
    useAdapter(adapterFor(401, errorEnvelope('UNAUTHENTICATED', 'Требуется авторизация')))

    const error = await captureError(apiRequest({ url: '/profile' }))

    expect(error.status).toBe(401)
    expect(error.code).toBe('UNAUTHENTICATED')
    expect(error.message).toBe('Требуется авторизация')
    expect(error.requestId).toBe('req-1')
  })

  it('нормализует 403 в FORBIDDEN', async () => {
    useAdapter(adapterFor(403, errorEnvelope('FORBIDDEN', 'Недостаточно прав')))

    const error = await captureError(apiRequest({ url: '/admin/products' }))

    expect(error.status).toBe(403)
    expect(error.code).toBe('FORBIDDEN')
  })

  it.each(['CSRF_TOKEN_INVALID', 'CSRF_ORIGIN_MISMATCH', 'CSRF_CROSS_SITE'] as const)(
    'сохраняет CSRF-код %s из конверта ошибки',
    async (code) => {
      useAdapter(adapterFor(403, errorEnvelope(code, 'Ошибка CSRF-проверки')))

      const error = await captureError(
        apiRequest({ url: '/auth/login', method: 'POST', data: { email: 'x' } }),
      )

      expect(error.status).toBe(403)
      expect(error.code).toBe(code)
      expect(error.message).toBe('Ошибка CSRF-проверки')
    },
  )

  it('сохраняет details валидации 422', async () => {
    const details = { fieldErrors: { email: ['Некорректный email'] } }
    useAdapter(adapterFor(422, errorEnvelope('VALIDATION_ERROR', 'Ошибка валидации', details)))

    const error = await captureError(
      apiRequest({ url: '/auth/login', method: 'POST', data: { email: 'x' } }),
    )

    expect(error.status).toBe(422)
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.details).toEqual(details)
  })

  it('нормализует 500 в INTERNAL_SERVER_ERROR', async () => {
    useAdapter(adapterFor(500, errorEnvelope('INTERNAL_SERVER_ERROR', 'Внутренняя ошибка сервера')))

    const error = await captureError(apiRequest({ url: '/health' }))

    expect(error.status).toBe(500)
    expect(error.code).toBe('INTERNAL_SERVER_ERROR')
  })

  it('нормализует 503 в SERVICE_UNAVAILABLE', async () => {
    useAdapter(adapterFor(503, errorEnvelope('SERVICE_UNAVAILABLE', 'База данных недоступна')))

    const error = await captureError(apiRequest({ url: '/health' }))

    expect(error.status).toBe(503)
    expect(error.code).toBe('SERVICE_UNAVAILABLE')
  })

  it('подставляет код по статусу, если тело ошибки не по контракту', async () => {
    useAdapter(adapterFor(404, { message: 'no such route' }))

    const error = await captureError(apiRequest({ url: '/missing' }))

    expect(error.status).toBe(404)
    expect(error.code).toBe('NOT_FOUND')
    expect(error.details).toBeNull()
  })

  it('берёт requestId из заголовка X-Request-ID при отсутствии meta', async () => {
    useAdapter(adapterFor(500, { unexpected: true }, { 'X-Request-ID': 'req-header' }))

    const error = await captureError(apiRequest({ url: '/health' }))

    expect(error.requestId).toBe('req-header')
  })

  it('различает сетевую ошибку: status null, isNetworkError true', async () => {
    useAdapter(async (config) => {
      throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
    })

    const error = await captureError(apiRequest({ url: '/products' }))

    expect(error.status).toBeNull()
    expect(error.code).toBe('NETWORK_ERROR')
    expect(error.isNetworkError).toBe(true)
    expect(error.requestId).toBeNull()
  })

  it('различает таймаут ECONNABORTED', async () => {
    useAdapter(async (config) => {
      throw new AxiosError('timeout of 10000ms exceeded', AxiosError.ECONNABORTED, config)
    })

    const error = await captureError(apiRequest({ url: '/products' }))

    expect(error.code).toBe('TIMEOUT')
    expect(error.status).toBeNull()
    expect(error.message).toContain('10000')
  })

  it('отклоняет ответ без meta.requestId как INVALID_RESPONSE', async () => {
    useAdapter(adapterFor(200, { success: true, data: { items: [] }, error: null, meta: {} }))

    const error = await captureError(apiRequest({ url: '/products' }))

    expect(error.code).toBe('INVALID_RESPONSE')
    expect(error.status).toBe(200)
  })

  it('отклоняет ответ без поля success', async () => {
    useAdapter(adapterFor(200, { data: { items: [] } }))

    const error = await captureError(apiRequest({ url: '/products' }))

    expect(error.code).toBe('INVALID_RESPONSE')
  })

  it('не превращает ошибку в resolve: rejected Promise доходит до вызывающего', async () => {
    useAdapter(adapterFor(503, errorEnvelope('SERVICE_UNAVAILABLE', 'Недоступно')))

    await expect(apiRequest({ url: '/health' })).rejects.toBeInstanceOf(ApiClientError)
    await expect(apiRequest({ url: '/health' })).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    })
  })

  it('нормализует произвольную ошибку через toApiClientError', () => {
    const plain = toApiClientError(new Error('boom'))
    expect(plain).toBeInstanceOf(ApiClientError)
    expect(plain.code).toBe('INVALID_RESPONSE')

    const already = toApiClientError(plain)
    expect(already).toBe(plain)
  })
})
