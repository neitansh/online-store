import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/admin.service', () => ({
  deleteProduct: vi.fn(),
  fetchAdminProduct: vi.fn(),
  fetchAdminProducts: vi.fn(),
  updateProduct: vi.fn(),
}))

import { ApiClientError } from '@/lib/api-client-error'
import * as adminService from '@/services/admin.service'
import { ADMIN_PAGE_SIZE, useAdminProductsStore } from '@/stores/admin-products'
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

describe('admin products store', () => {
  it('загружает товары через админский endpoint со статусом all по умолчанию', async () => {
    vi.mocked(adminService.fetchAdminProducts).mockResolvedValue(
      list([product()], 1),
    )
    const store = useAdminProductsStore()

    await store.load()

    expect(adminService.fetchAdminProducts).toHaveBeenCalledWith(
      {
        limit: ADMIN_PAGE_SIZE,
        offset: 0,
        q: undefined,
        status: 'all',
      },
      undefined,
    )
    expect(store.items).toHaveLength(1)
    expect(store.total).toBe(1)
    expect(store.state).toBe('success')
  })

  it('смена статуса сбрасывает страницу и передаёт фильтр в запрос', async () => {
    vi.mocked(adminService.fetchAdminProducts).mockResolvedValue(list([], 0))
    const store = useAdminProductsStore()

    store.setPage(3)
    store.setStatus('inactive')
    await store.load()

    expect(store.page).toBe(1)
    expect(adminService.fetchAdminProducts).toHaveBeenCalledWith(
      {
        limit: ADMIN_PAGE_SIZE,
        offset: 0,
        q: undefined,
        status: 'inactive',
      },
      undefined,
    )
  })

  it('поиск обрезает пробелы, сбрасывает страницу и уходит в q', async () => {
    vi.mocked(adminService.fetchAdminProducts).mockResolvedValue(list([], 0))
    const store = useAdminProductsStore()

    store.setPage(2)
    store.setSearch('  rtx  ')
    expect(store.page).toBe(1)
    await store.load()

    expect(adminService.fetchAdminProducts).toHaveBeenCalledWith(
      {
        limit: ADMIN_PAGE_SIZE,
        offset: 0,
        q: 'rtx',
        status: 'all',
      },
      undefined,
    )
  })

  it('при page > totalPages перезагружает последнюю доступную страницу', async () => {
    const remaining = product({ id: 'p-21' })
    vi.mocked(adminService.fetchAdminProducts)
      .mockResolvedValueOnce(list([], 21))
      .mockResolvedValueOnce(list([remaining], 21))
    const store = useAdminProductsStore()

    store.setPage(5)
    await store.load()

    const request = vi.mocked(adminService.fetchAdminProducts)
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[0]?.[0]).toMatchObject({ offset: 80 })
    expect(request.mock.calls[1]?.[0]).toMatchObject({ offset: 20 })
    expect(store.page).toBe(2)
    expect(store.totalPages).toBe(2)
    expect(store.items).toEqual([remaining])
    expect(store.state).toBe('success')
  })

  it('upsert учитывает активный статус-фильтр и не плодит дубли', () => {
    const store = useAdminProductsStore()
    store.setStatus('active')

    const active = product({ id: 'a1', isActive: true })
    store.upsert(active)
    expect(store.items.map((item) => item.id)).toEqual(['a1'])
    expect(store.total).toBe(1)

    store.upsert({ ...active, name: 'Обновлённый' })
    expect(store.items).toHaveLength(1)
    expect(store.items[0]?.name).toBe('Обновлённый')
    expect(store.total).toBe(1)

    store.upsert({ ...active, isActive: false })
    expect(store.items).toEqual([])
    expect(store.total).toBe(0)

    store.upsert(product({ id: 'h1', isActive: false }))
    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
  })

  it('removeById уменьшает total только для существующей позиции, remove вызывает DELETE', async () => {
    vi.mocked(adminService.deleteProduct).mockResolvedValue(undefined)
    const store = useAdminProductsStore()

    store.upsert(product({ id: 'p1' }))
    store.upsert(product({ id: 'p2' }))
    expect(store.total).toBe(2)

    store.removeById('p1')
    expect(store.items.map((item) => item.id)).toEqual(['p2'])
    expect(store.total).toBe(1)

    store.removeById('missing')
    expect(store.total).toBe(1)

    await store.remove('p2')
    expect(adminService.deleteProduct).toHaveBeenCalledWith('p2')
    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
  })

  it('restore отправляет PATCH isActive: true и обновляет товар в списке', async () => {
    const restored = product({ id: 'h1', isActive: true })
    vi.mocked(adminService.updateProduct).mockResolvedValue(restored)
    const store = useAdminProductsStore()

    store.upsert(product({ id: 'h1', isActive: false }))
    await store.restore('h1')

    expect(adminService.updateProduct).toHaveBeenCalledWith('h1', { isActive: true })
    expect(store.items[0]?.isActive).toBe(true)
    expect(store.total).toBe(1)
  })

  it('restore убирает товар из списка скрытых и уменьшает total', async () => {
    const restored = product({ id: 'h1', isActive: true })
    vi.mocked(adminService.updateProduct).mockResolvedValue(restored)
    const store = useAdminProductsStore()
    store.setStatus('inactive')
    store.upsert(product({ id: 'h1', isActive: false }))
    expect(store.total).toBe(1)

    await store.restore('h1')

    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
  })

  it('loadOne загружает скрытый товар через админский метод', async () => {
    const hidden = product({ id: 'p hidden', isActive: false })
    vi.mocked(adminService.fetchAdminProduct).mockResolvedValue(hidden)
    const store = useAdminProductsStore()

    const result = await store.loadOne('p hidden')

    expect(adminService.fetchAdminProduct).toHaveBeenCalledWith('p hidden', undefined)
    expect(result).toEqual(hidden)
  })

  it('очищает старую ошибку при старте нового load', async () => {
    vi.mocked(adminService.fetchAdminProducts).mockRejectedValueOnce(
      new ApiClientError({
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'boom',
        requestId: 'req-2',
        details: null,
      }),
    )
    const store = useAdminProductsStore()
    await store.load()
    expect(store.state).toBe('error')
    expect(store.error?.requestId).toBe('req-2')

    let resolveLoad: ((value: ProductListDto) => void) | undefined
    vi.mocked(adminService.fetchAdminProducts).mockImplementationOnce(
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
})
