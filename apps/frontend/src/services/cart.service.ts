import { apiRequest } from '@/lib/api-client'
import type { CartDto } from '@/types/api'

interface CartResponse {
  cart: CartDto
}

async function unwrapCart(config: Parameters<typeof apiRequest>[0]): Promise<CartDto> {
  const response = await apiRequest<CartResponse>(config)

  return response.cart
}

export function fetchCart(signal?: AbortSignal): Promise<CartDto> {
  return unwrapCart({ url: '/cart', method: 'GET', signal })
}

export function addCartItem(
  input: { productId: string; quantity: number },
  signal?: AbortSignal,
): Promise<CartDto> {
  return unwrapCart({ url: '/cart/items', method: 'POST', data: input, signal })
}

export function updateCartItem(
  itemId: string,
  quantity: number,
  signal?: AbortSignal,
): Promise<CartDto> {
  return unwrapCart({
    url: `/cart/items/${encodeURIComponent(itemId)}`,
    method: 'PATCH',
    data: { quantity },
    signal,
  })
}

export function removeCartItem(itemId: string, signal?: AbortSignal): Promise<CartDto> {
  return unwrapCart({
    url: `/cart/items/${encodeURIComponent(itemId)}`,
    method: 'DELETE',
    signal,
  })
}

export function clearCart(signal?: AbortSignal): Promise<CartDto> {
  return unwrapCart({ url: '/cart', method: 'DELETE', signal })
}
