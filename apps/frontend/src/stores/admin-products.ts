import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { fetchProducts } from '@/services/products.service'
import type { ProductDto } from '@/types/api'
import type { RequestState } from '@/types/request'

export const ADMIN_PAGE_SIZE = 20

/**
 * Кэш последней страницы админ-каталога: PATCH/DELETE отвечают товаром,
 * а публичный GET отдаёт только активные позиции.
 */
export const useAdminProductsStore = defineStore('adminProducts', () => {
  const items = ref<ProductDto[]>([])
  const total = ref(0)
  const state = ref<RequestState>('idle')
  const error = ref<UiError | null>(null)

  const page = computed(() => Math.floor(offset.value / limit.value) + 1)
  const offset = ref(0)
  const limit = ref(ADMIN_PAGE_SIZE)
  const totalPages = ref(1)
  const search = ref('')

  async function load(signal?: AbortSignal): Promise<void> {
    state.value = 'loading'
    error.value = null

    try {
      const result = await fetchProducts(
        {
          limit: limit.value,
          offset: offset.value,
          q: search.value.length > 0 ? search.value : undefined,
          sort: 'newest',
        },
        signal,
      )

      items.value = result.items
      total.value = result.total
      totalPages.value = Math.max(1, Math.ceil(result.total / limit.value))
      state.value = 'success'
    } catch (caught) {
      const apiError = toApiClientError(caught)
      if (apiError.isCanceled) {
        return
      }

      error.value = describeError(caught)
      state.value = 'error'
    }
  }

  function setPage(next: number): void {
    const target = Math.max(1, Math.floor(next))
    offset.value = (target - 1) * limit.value
  }

  function findById(id: string): ProductDto | null {
    return items.value.find((product) => product.id === id) ?? null
  }

  function upsert(product: ProductDto): void {
    const index = items.value.findIndex((item) => item.id === product.id)
    if (index === -1) {
      items.value = [product, ...items.value]
      total.value += 1
    } else {
      items.value = items.value.map((item) => (item.id === product.id ? product : item))
    }
  }

  function removeById(id: string): void {
    items.value = items.value.filter((item) => item.id !== id)
    total.value = Math.max(0, total.value - 1)
  }

  return {
    items,
    total,
    state,
    error,
    page,
    limit,
    totalPages,
    search,
    load,
    setPage,
    findById,
    upsert,
    removeById,
  }
})
