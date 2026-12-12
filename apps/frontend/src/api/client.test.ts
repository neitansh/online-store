import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, request } from '@/api/client'

type FetchHandler = (
  input: string | URL | Request,
  init?: RequestInit,
) => Response | Promise<Response>

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubFetch(handler: FetchHandler) {
  const fetchMock = vi.fn<FetchHandler>(async (input, init) => handler(input, init))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }

  throw new Error('Ожидалась ошибка, но запрос завершился успешно')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('request', () => {
  it('разбирает успешный конверт { data } и передаёт нужные заголовки', async () => {
    const fetchMock = stubFetch(() => jsonResponse({ data: { id: 'p1', name: 'Кружка' } }))

    const result = await request<{ id: string; name: string }>('/products/p1')

    expect(result).toEqual({ id: 'p1', name: 'Кружка' })

    const [input, init] = fetchMock.mock.calls[0] ?? []
    expect(String(input)).toBe('/api/products/p1')
    expect(init?.method).toBe('GET')
    expect(init?.credentials).toBe('include')
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
  })

  it('превращает 503 с error envelope в ApiError с кодом, сообщением и details', async () => {
    stubFetch(() =>
      jsonResponse(
        {
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database is down',
            details: { latencyMs: 0 },
          },
        },
        503,
      ),
    )

    const error = await captureError(request('/health'))

    if (!(error instanceof ApiError)) {
      throw new Error(`Ожидался ApiError, получено: ${String(error)}`)
    }

    expect(error.status).toBe(503)
    expect(error.code).toBe('DATABASE_UNAVAILABLE')
    expect(error.message).toBe('Database is down')
    expect(error.details).toEqual({ latencyMs: 0 })
  })

  it('сообщает о сетевом сбое как NETWORK_ERROR со статусом 0', async () => {
    stubFetch(() => Promise.reject(new TypeError('fetch failed')))

    const error = await captureError(request('/products'))

    if (!(error instanceof ApiError)) {
      throw new Error(`Ожидался ApiError, получено: ${String(error)}`)
    }

    expect(error.status).toBe(0)
    expect(error.code).toBe('NETWORK_ERROR')
    expect(error.message).toContain('fetch failed')
  })

  it('пробрасывает AbortError без оборачивания в ApiError', async () => {
    stubFetch(() => Promise.reject(new DOMException('Отменено', 'AbortError')))

    const error = await captureError(request('/products', { signal: new AbortController().signal }))

    expect(error).toBeInstanceOf(DOMException)
    expect(error instanceof ApiError).toBe(false)
  })
})
