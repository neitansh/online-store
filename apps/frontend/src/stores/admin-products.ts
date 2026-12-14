import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { pageCount } from '@/lib/pagination'
import {
  deleteProduct,
  fetchAdminProduct,
  fetchAdminProducts,
  updateProduct,
} from '@/services/admin.service'
import type { AdminProductStatus, ProductDto } from '@/types/api'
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

  const offset = ref(0)
  const limit = ref(ADMIN_PAGE_SIZE)
  const search = ref('')
  const status = ref<AdminProductStatus>('all')

  const page = computed(() => Math.floor(offset.value / limit.value) + 1)
  const totalPages = computed(() => pageCount(total.value, limit.value))

  async function requestPage(signal?: AbortSignal) {
    return fetchAdminProducts(
      {
        limit: limit.value,
        offset: offset.value,
        q: search.value.length > 0 ? search.value : undefined,
        status: status.value,
      },
      signal,
    )
  }

  async function load(signal?: AbortSignal): Promise<void> {
    state.value = 'loading'
    error.value = null

    try {
      let result = await requestPage(signal)
      const lastPage = pageCount(result.total, limit.value)

      if (page.value > lastPage) {
        offset.value = (lastPage - 1) * limit.value
        result = await requestPage(signal)
      }

      items.value = result.items
      total.value = result.total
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

  function loadOne(id: string, signal?: AbortSignal): Promise<ProductDto> {
    return fetchAdminProduct(id, signal)
  }

  function setPage(next: number): void {
    const target = Math.max(1, Math.floor(next))
    offset.value = (target - 1) * limit.value
  }

  function setSearch(value: string): void {
    search.value = value.trim()
    offset.value = 0
  }

  function setStatus(value: AdminProductStatus): void {
    status.value = value
    offset.value = 0
  }

  function findById(id: string): ProductDto | null {
    return items.value.find((product) => product.id === id) ?? null
  }

  function matchesFilter(product: ProductDto): boolean {
    if (status.value === 'active') return product.isActive
    if (status.value === 'inactive') return !product.isActive
    return true
  }

  function upsert(product: ProductDto): void {
    const index = items.value.findIndex((item) => item.id === product.id)

    if (!matchesFilter(product)) {
      if (index !== -1) {
        items.value = items.value.filter((item) => item.id !== product.id)
        total.value = Math.max(0, total.value - 1)
      }
      return
    }

    if (index === -1) {
      items.value = [product, ...items.value]
      total.value += 1
    } else {
      items.value = items.value.map((item) => (item.id === product.id ? product : item))
    }
  }

  function removeById(id: string): void {
    const exists = items.value.some((item) => item.id === id)
    if (!exists) {
      return
    }

    items.value = items.value.filter((item) => item.id !== id)
    total.value = Math.max(0, total.value - 1)
  }

  async function remove(id: string): Promise<void> {
    await deleteProduct(id)
    removeById(id)
  }

  async function restore(id: string): Promise<ProductDto> {
    const updated = await updateProduct(id, { isActive: true })
    upsert(updated)
    return updated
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
    status,
    load,
    loadOne,
    setPage,
    setSearch,
    setStatus,
    findById,
    upsert,
    removeById,
    remove,
    restore,
  }
})
