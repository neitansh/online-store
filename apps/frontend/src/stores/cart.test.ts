import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/cart.service', () => ({
  fetchCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItem: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
}))

import { ApiClientError } from '@/lib/api-client-error'
import * as cartService from '@/services/cart.service'
import { useCartStore } from '@/stores/cart'
import type { CartDto } from '@/types/api'

const cartWithItem: CartDto = {
  items: [
    {
      id: 'item-1',
      productId: 'product-1',
      name: 'Кружка',
      imageUrl: null,
      price: '499.00',
      quantity: 2,
      stock: 5,
      lineTotal: '998.00',
    },
  ],
  totalQuantity: 2,
  totalAmount: '998.00',
}

const emptyCart: CartDto = { items: [], totalQuantity: 0, totalAmount: '0.00' }

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('cart store', () => {
  it('load берёт корзину с сервера и считает агрегаты', async () => {
    vi.mocked(cartService.fetchCart).mockResolvedValue(cartWithItem)
    const store = useCartStore()

    await store.load()

    expect(store.state).toBe('success')
    expect(store.items).toHaveLength(1)
    expect(store.count).toBe(2)
    expect(store.totalAmount).toBe('998.00')
    expect(store.isEmpty).toBe(false)
  })

  it('пустая корзина помечается через isEmpty', async () => {
    vi.mocked(cartService.fetchCart).mockResolvedValue(emptyCart)
    const store = useCartStore()

    await store.load()

    expect(store.isEmpty).toBe(true)
    expect(store.count).toBe(0)
  })

  it('add передаёт товар и количество, состояние берётся из ответа сервера', async () => {
    vi.mocked(cartService.addCartItem).mockResolvedValue(cartWithItem)
    const store = useCartStore()

    const ok = await store.add('product-1', 2)

    expect(ok).toBe(true)
    expect(cartService.addCartItem).toHaveBeenCalledWith({ productId: 'product-1', quantity: 2 })
    expect(store.count).toBe(2)
    expect(store.pendingItemId).toBeNull()
  })

  it('add при OUT_OF_STOCK оставляет корзину и отдаёт ошибку', async () => {
    vi.mocked(cartService.addCartItem).mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: 'OUT_OF_STOCK',
        message: 'Недостаточно товара на складе',
        requestId: 'req-7',
        details: null,
      }),
    )
    const store = useCartStore()

    const ok = await store.add('product-1', 99)

    expect(ok).toBe(false)
    expect(store.state).toBe('error')
    expect(store.error?.code).toBe('OUT_OF_STOCK')
    expect(store.error?.message).toBe('Недостаточно товара на складе')
    expect(store.error?.requestId).toBe('req-7')
    expect(store.count).toBe(0)
  })

  it('updateQuantity меняет количество через сервер', async () => {
    vi.mocked(cartService.updateCartItem).mockResolvedValue(cartWithItem)
    const store = useCartStore()

    const ok = await store.updateQuantity('item-1', 2)

    expect(ok).toBe(true)
    expect(cartService.updateCartItem).toHaveBeenCalledWith('item-1', 2)
    expect(store.items[0]?.quantity).toBe(2)
  })

  it('remove и clear обновляют корзину из ответа', async () => {
    vi.mocked(cartService.removeCartItem).mockResolvedValue(emptyCart)
    vi.mocked(cartService.clearCart).mockResolvedValue(emptyCart)
    const store = useCartStore()

    expect(await store.remove('item-1')).toBe(true)
    expect(cartService.removeCartItem).toHaveBeenCalledWith('item-1')

    expect(await store.clear()).toBe(true)
    expect(store.isEmpty).toBe(true)
    expect(store.isClearing).toBe(false)
  })

  it('не позволяет устаревшему load затереть добавленный товар', async () => {
    let resolveLoad: ((value: CartDto) => void) | undefined
    vi.mocked(cartService.fetchCart).mockImplementation(
      () =>
        new Promise<CartDto>((resolve) => {
          resolveLoad = resolve
        }),
    )
    vi.mocked(cartService.addCartItem).mockResolvedValue(cartWithItem)
    const store = useCartStore()

    const pendingLoad = store.load()
    await store.add('product-1', 2)
    resolveLoad?.(emptyCart)
    await pendingLoad

    expect(store.count).toBe(2)
    expect(store.items).toHaveLength(1)
  })

  it('reset сбрасывает локальное состояние после заказа', async () => {
    vi.mocked(cartService.fetchCart).mockResolvedValue(cartWithItem)
    const store = useCartStore()

    await store.load()
    store.reset()

    expect(store.cart).toBeNull()
    expect(store.state).toBe('idle')
    expect(store.count).toBe(0)
  })
})
