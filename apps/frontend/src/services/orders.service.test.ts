import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api-client', () => ({
  apiRequest: vi.fn(),
}))

import { apiRequest } from '@/lib/api-client'
import {
  cancelOrder,
  createIdempotencyKey,
  createOrder,
  fetchOrders,
} from '@/services/orders.service'

const request = vi.mocked(apiRequest)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('orders service', () => {
  it('createOrder передаёт Idempotency-Key заголовком и не зависит от тела', async () => {
    request.mockResolvedValue({ order: { id: 'o1', status: 'PENDING' } })

    const order = await createOrder('key-1')

    expect(order).toEqual({ id: 'o1', status: 'PENDING' })
    expect(request).toHaveBeenCalledWith({
      url: '/orders',
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      signal: undefined,
    })
  })

  it('cancelOrder вызывает POST /orders/:id/cancel', async () => {
    request.mockResolvedValue({ order: { id: 'o1', status: 'CANCELLED' } })

    const order = await cancelOrder('o1')

    expect(order.status).toBe('CANCELLED')
    expect(request).toHaveBeenCalledWith({
      url: '/orders/o1/cancel',
      method: 'POST',
      signal: undefined,
    })
  })

  it('fetchOrders передаёт limit и offset', async () => {
    request.mockResolvedValue({ items: [], total: 0, limit: 10, offset: 10 })

    await fetchOrders({ limit: 10, offset: 10 })

    expect(request).toHaveBeenCalledWith({
      url: '/orders',
      method: 'GET',
      params: { limit: 10, offset: 10 },
      signal: undefined,
    })
  })

  it('createIdempotencyKey возвращает уникальные ключи', () => {
    const first = createIdempotencyKey()
    const second = createIdempotencyKey()

    expect(first).toMatch(/^[0-9a-f-]{32,36}$/)
    expect(first).not.toBe(second)
  })
})
