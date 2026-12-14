import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/products.service', () => ({
  fetchProducts: vi.fn(),
}))

import { ApiClientError } from '@/lib/api-client-error'
import * as productsService from '@/services/products.service'
import { useCatalogStore } from '@/stores/catalog'
import type { ProductDto, ProductListDto } from '@/types/api'

function product(overrides: Partial<ProductDto> = {}): ProductDto {
  return {
    id: 'p1',
    name: 'Товар',
    description: null,
    price: '100.00',
    imageUrl: null,
    stock: 5,
    isActive: true,
    category: 'GPU',
    brand: null,
    tagline: null,
    specs: null,
    isFeatured: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function list(items: ProductDto[], total: number): ProductListDto {
  return { items, total }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('catalog store', () => {
  it('при page > totalPages перезагружает последнюю доступную страницу, сохраняя фильтры', async () => {
    const lastProduct = product({ id: 'p-last' })
    vi.mocked(productsService.fetchProducts)
      .mockResolvedValueOnce(list([], 25))
      .mockResolvedValueOnce(list([lastProduct], 25))
    const store = useCatalogStore()

    store.setSearch('rtx')
    store.setCategory('GPU')
    store.setPage(99)
    await store.load()

    const request = vi.mocked(productsService.fetchProducts)
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      limit: 12,
      offset: 98 * 12,
      q: 'rtx',
      category: 'GPU',
    })
    expect(request.mock.calls[1]?.[0]).toMatchObject({
      limit: 12,
      offset: 24,
      q: 'rtx',
      category: 'GPU',
    })
    expect(store.page).toBe(3)
    expect(store.totalPages).toBe(3)
    expect(store.items).toEqual([lastProduct])
    expect(store.state).toBe('success')
    expect(store.loadedKey).toBe(store.queryKey)
  })

  it('для пустого каталога ?page=99 сводится к первой странице без цикла', async () => {
    vi.mocked(productsService.fetchProducts).mockResolvedValue(list([], 0))
    const store = useCatalogStore()

    store.setPage(99)
    await store.load()

    expect(productsService.fetchProducts).toHaveBeenCalledTimes(2)
    expect(store.page).toBe(1)
    expect(store.state).toBe('success')
    expect(store.error).toBeNull()
  })

  it('очищает старую ошибку при старте нового load', async () => {
    vi.mocked(productsService.fetchProducts).mockRejectedValueOnce(
      new ApiClientError({
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'boom',
        requestId: 'req-1',
        details: null,
      }),
    )
    const store = useCatalogStore()
    await store.load()
    expect(store.state).toBe('error')
    expect(store.error?.requestId).toBe('req-1')

    let resolveLoad: ((value: ProductListDto) => void) | undefined
    vi.mocked(productsService.fetchProducts).mockImplementationOnce(
      () =>
        new Promise<ProductListDto>((resolve) => {
          resolveLoad = resolve
        }),
    )

    const pending = store.load()
    expect(store.state).toBe('loading')
    expect(store.error).toBeNull()

    resolveLoad?.(list([], 0))
    await pending
    expect(store.state).toBe('success')
    expect(store.error).toBeNull()
  })

  it('setSearch, setCategory и setPage сбрасывают offset при смене фильтра', () => {
    const store = useCatalogStore()

    store.setPage(4)
    expect(store.page).toBe(4)

    store.setSearch('  cpu  ')
    expect(store.search).toBe('cpu')
    expect(store.page).toBe(1)

    store.setPage(3)
    store.setCategory('CPU')
    expect(store.category).toBe('CPU')
    expect(store.page).toBe(1)
  })
})
