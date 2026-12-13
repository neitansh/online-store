import { apiRequest } from '@/lib/api-client'
import type { OrderDto, OrderListDto, OrderListQuery, OrderResponse } from '@/types/api'

export function fetchOrders(
  query: OrderListQuery = {},
  signal?: AbortSignal,
): Promise<OrderListDto> {
  const params: Record<string, string | number> = {}

  if (query.limit !== undefined) params.limit = query.limit
  if (query.offset !== undefined) params.offset = query.offset
  if (query.status !== undefined) params.status = query.status

  return apiRequest<OrderListDto>({ url: '/orders', method: 'GET', params, signal })
}

export async function fetchOrder(id: string, signal?: AbortSignal): Promise<OrderDto> {
  const response = await apiRequest<OrderResponse>({
    url: `/orders/${encodeURIComponent(id)}`,
    method: 'GET',
    signal,
  })

  return response.order
}

export async function createOrder(idempotencyKey: string, signal?: AbortSignal): Promise<OrderDto> {
  const response = await apiRequest<OrderResponse>({
    url: '/orders',
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    signal,
  })

  return response.order
}

export async function cancelOrder(id: string, signal?: AbortSignal): Promise<OrderDto> {
  const response = await apiRequest<OrderResponse>({
    url: `/orders/${encodeURIComponent(id)}/cancel`,
    method: 'POST',
    signal,
  })

  return response.order
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
