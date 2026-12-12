import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { fetchProducts } from '@/api/products'
import type { Product } from '@/api/products'
import { toApiError } from '@/api/client'
import type { RequestState } from '@/types/request'

export const useCatalogStore = defineStore('catalog', () => {
  const state = ref<RequestState>('idle')
  const items = ref<Product[]>([])
  const total = ref(0)
  const error = ref<string | null>(null)
  const errorCode = ref<string | null>(null)

  const isLoading = computed(() => state.value === 'loading')
  const isEmpty = computed(() => state.value === 'success' && items.value.length === 0)

  async function load(signal?: AbortSignal): Promise<void> {
    state.value = 'loading'
    error.value = null
    errorCode.value = null

    try {
      const result = await fetchProducts(signal)
      items.value = result.items
      total.value = result.total
      state.value = 'success'
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        return
      }

      const apiError = toApiError(caught)
      items.value = []
      total.value = 0
      error.value = apiError.message
      errorCode.value = apiError.code
      state.value = 'error'
    }
  }

  return {
    state,
    items,
    total,
    error,
    errorCode,
    isLoading,
    isEmpty,
    load,
  }
})
