import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import * as cartService from '@/services/cart.service'
import type { CartDto, CartItemDto } from '@/types/api'
import type { RequestState } from '@/types/request'

function sameItem(left: CartItemDto, right: CartItemDto): boolean {
  return (
    left.id === right.id &&
    left.productId === right.productId &&
    left.name === right.name &&
    left.imageUrl === right.imageUrl &&
    left.price === right.price &&
    left.quantity === right.quantity &&
    left.stock === right.stock &&
    left.lineTotal === right.lineTotal
  )
}

export const useCartStore = defineStore('cart', () => {
  const cart = ref<CartDto | null>(null)
  const state = ref<RequestState>('idle')
  const error = ref<UiError | null>(null)
  const pendingItemIds = ref<string[]>([])
  const isClearing = ref(false)

  // Защита от гонки: load(), запущенный до мутации, не должен затереть
  // более новый ответ add/update/remove/clear.
  let loadGeneration = 0
  let mutationGeneration = 0
  let mutationQueue: Promise<unknown> = Promise.resolve()

  const items = computed(() => cart.value?.items ?? [])
  const count = computed(() => cart.value?.totalQuantity ?? 0)
  const totalAmount = computed(() => cart.value?.totalAmount ?? '0.00')
  const isEmpty = computed(() => state.value === 'success' && items.value.length === 0)
  const isLoading = computed(() => state.value === 'loading')
  const pendingItemId = computed(() => pendingItemIds.value[0] ?? null)
  const isBusy = computed(() => pendingItemIds.value.length > 0 || isClearing.value)

  function apply(next: CartDto): void {
    const previous = new Map((cart.value?.items ?? []).map((item) => [item.id, item]))
    cart.value = {
      ...next,
      items: next.items.map((item) => {
        const old = previous.get(item.id)
        return old && sameItem(old, item) ? old : item
      }),
    }
    state.value = 'success'
    error.value = null
  }

  function commit(next: CartDto): void {
    mutationGeneration += 1
    loadGeneration += 1
    apply(next)
  }

  function fail(caught: unknown): void {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled) {
      return
    }

    error.value = describeError(caught)
    state.value = 'error'
  }

  function markPending(itemId: string): void {
    if (pendingItemIds.value.includes(itemId)) return
    pendingItemIds.value = [...pendingItemIds.value, itemId]
  }

  function releasePending(itemId: string): void {
    pendingItemIds.value = pendingItemIds.value.filter((id) => id !== itemId)
  }

  // Сервер возвращает корзину целиком. Последовательная очередь не даёт
  // ответам разных позиций перезаписать друг друга.
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = mutationQueue.then(task, task)
    mutationQueue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  async function load(signal?: AbortSignal): Promise<void> {
    const generation = ++loadGeneration
    const startedAtMutation = mutationGeneration
    state.value = 'loading'
    error.value = null

    try {
      const next = await cartService.fetchCart(signal)

      if (generation !== loadGeneration || startedAtMutation !== mutationGeneration) {
        return
      }

      apply(next)
    } catch (caught) {
      if (generation !== loadGeneration || startedAtMutation !== mutationGeneration) {
        return
      }

      fail(caught)
    }
  }

  async function add(productId: string, quantity = 1): Promise<boolean> {
    markPending(productId)
    error.value = null

    try {
      return await enqueue(async () => {
        commit(await cartService.addCartItem({ productId, quantity }))
        return true
      })
    } catch (caught) {
      fail(caught)
      return false
    } finally {
      releasePending(productId)
    }
  }

  async function updateQuantity(itemId: string, quantity: number): Promise<boolean> {
    markPending(itemId)
    error.value = null

    try {
      return await enqueue(async () => {
        commit(await cartService.updateCartItem(itemId, quantity))
        return true
      })
    } catch (caught) {
      fail(caught)
      return false
    } finally {
      releasePending(itemId)
    }
  }

  async function remove(itemId: string): Promise<boolean> {
    markPending(itemId)
    error.value = null

    try {
      return await enqueue(async () => {
        commit(await cartService.removeCartItem(itemId))
        return true
      })
    } catch (caught) {
      fail(caught)
      return false
    } finally {
      releasePending(itemId)
    }
  }

  async function clear(): Promise<boolean> {
    isClearing.value = true
    error.value = null

    try {
      return await enqueue(async () => {
        commit(await cartService.clearCart())
        return true
      })
    } catch (caught) {
      fail(caught)
      return false
    } finally {
      isClearing.value = false
    }
  }

  function reset(): void {
    mutationGeneration += 1
    loadGeneration += 1
    cart.value = null
    state.value = 'idle'
    error.value = null
    pendingItemIds.value = []
    isClearing.value = false
  }

  function clearError(): void {
    error.value = null
  }

  return {
    cart,
    state,
    error,
    pendingItemId,
    pendingItemIds,
    isClearing,
    items,
    count,
    totalAmount,
    isEmpty,
    isLoading,
    isBusy,
    load,
    add,
    updateQuantity,
    remove,
    clear,
    reset,
    clearError,
  }
})
