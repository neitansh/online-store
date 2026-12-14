import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { pageCount } from '@/lib/pagination'
import { fetchProducts } from '@/services/products.service'
import { PRODUCT_SORTS } from '@/types/api'
import type { ProductCategory, ProductDto, ProductSort } from '@/types/api'
import type { RequestState } from '@/types/request'

export const CATALOG_PAGE_SIZE = 12

export const PRODUCT_SORT_LABELS: Record<ProductSort, string> = {
  newest: 'Сначала новые',
  price_asc: 'Сначала дешёвые',
  price_desc: 'Сначала дорогие',
  name: 'По названию',
}

function clampPage(value: number): number {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1
}

export function isProductSort(value: unknown): value is ProductSort {
  return typeof value === 'string' && (PRODUCT_SORTS as readonly string[]).includes(value)
}

export const useCatalogStore = defineStore('catalog', () => {
  const state = ref<RequestState>('idle')
  const items = ref<ProductDto[]>([])
  const total = ref(0)
  const error = ref<UiError | null>(null)
  const search = ref('')
  const sort = ref<ProductSort>('newest')
  const category = ref<ProductCategory | ''>('')
  const minPrice = ref('')
  const maxPrice = ref('')
  const inStock = ref(false)
  const limit = ref(CATALOG_PAGE_SIZE)
  const offset = ref(0)
  const loadedKey = ref<string | null>(null)

  const queryKey = computed(() =>
    JSON.stringify({
      limit: limit.value,
      offset: offset.value,
      q: search.value,
      sort: sort.value,
      category: category.value,
      min: minPrice.value,
      max: maxPrice.value,
      stock: inStock.value,
    }),
  )
  const page = computed(() => Math.floor(offset.value / limit.value) + 1)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit.value)))
  const hasPreviousPage = computed(() => offset.value > 0)
  const hasNextPage = computed(() => offset.value + limit.value < total.value)
  const isLoading = computed(() => state.value === 'loading')
  const isEmpty = computed(() => state.value === 'success' && items.value.length === 0)

  function setSearch(value: string): void {
    search.value = value.trim()
    offset.value = 0
  }

  function setSort(value: ProductSort): void {
    sort.value = value
    offset.value = 0
  }

  function setCategory(value: ProductCategory | ''): void {
    category.value = value
    offset.value = 0
  }

  function setPriceRange(min: string, max: string): void {
    minPrice.value = min
    maxPrice.value = max
    offset.value = 0
  }

  function setInStock(value: boolean): void {
    inStock.value = value
    offset.value = 0
  }

  function setPage(value: number): void {
    const requested = clampPage(value)
    // Пока total неизвестен (deep link ?page=3), не срезаем страницу до первой.
    const target = total.value > 0 ? Math.min(requested, totalPages.value) : requested
    offset.value = (target - 1) * limit.value
  }

  async function requestPage(signal?: AbortSignal) {
    return fetchProducts(
      {
        limit: limit.value,
        offset: offset.value,
        q: search.value.length > 0 ? search.value : undefined,
        sort: sort.value,
        category: category.value || undefined,
        minPrice: minPrice.value || undefined,
        maxPrice: maxPrice.value || undefined,
        inStock: inStock.value || undefined,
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

      const key = queryKey.value
      error.value = null
      items.value = result.items
      total.value = result.total
      loadedKey.value = key
      state.value = 'success'
    } catch (caught) {
      const apiError = toApiClientError(caught)
      if (apiError.isCanceled) {
        return
      }

      items.value = []
      total.value = 0
      loadedKey.value = null
      error.value = describeError(caught)
      state.value = 'error'
    }
  }

  function reset(): void {
    loadedKey.value = null
    state.value = 'idle'
    items.value = []
    total.value = 0
    error.value = null
    search.value = ''
    sort.value = 'newest'
    category.value = ''
    minPrice.value = ''
    maxPrice.value = ''
    inStock.value = false
    offset.value = 0
  }

  return {
    state,
    items,
    total,
    error,
    search,
    sort,
    category,
    minPrice,
    maxPrice,
    inStock,
    limit,
    offset,
    loadedKey,
    queryKey,
    page,
    totalPages,
    hasPreviousPage,
    hasNextPage,
    isLoading,
    isEmpty,
    setSearch,
    setSort,
    setCategory,
    setPriceRange,
    setInStock,
    setPage,
    load,
    reset,
  }
})
