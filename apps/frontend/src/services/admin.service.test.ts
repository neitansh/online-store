import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api-client', () => ({
  apiRequest: vi.fn(),
}))

import { apiRequest } from '@/lib/api-client'
import {
  createProduct,
  deleteProduct,
  fetchAdminOrders,
  fetchAdminProduct,
  fetchAdminProducts,
  fetchAdminStats,
  fetchAdminUsers,
  updateOrderStatus,
  updateProduct,
  updateUserRole,
} from '@/services/admin.service'

const request = vi.mocked(apiRequest)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('admin service', () => {
  it('fetchAdminProducts передаёт пагинацию, статус и непустой поиск', async () => {
    request.mockResolvedValue({ items: [], total: 0 })

    await fetchAdminProducts({ limit: 20, offset: 40, status: 'inactive', q: 'rtx' })

    expect(request).toHaveBeenCalledWith({
      url: '/admin/products',
      method: 'GET',
      params: { limit: 20, offset: 40, status: 'inactive', q: 'rtx' },
      signal: undefined,
    })
  })

  it('fetchAdminProducts не передаёт пустой q и отсутствующий статус', async () => {
    request.mockResolvedValue({ items: [], total: 0 })

    await fetchAdminProducts({ limit: 20, offset: 0, q: '' })

    expect(request).toHaveBeenCalledWith({
      url: '/admin/products',
      method: 'GET',
      params: { limit: 20, offset: 0 },
      signal: undefined,
    })
  })

  it('fetchAdminProduct кодирует id и возвращает товар', async () => {
    const product = { id: 'p 1', name: 'Скрытый товар', isActive: false }
    request.mockResolvedValue({ product })

    const result = await fetchAdminProduct('p 1')

    expect(result).toEqual(product)
    expect(request).toHaveBeenCalledWith({
      url: '/admin/products/p%201',
      method: 'GET',
      signal: undefined,
    })
  })

  it('createProduct отправляет POST /admin/products и возвращает product', async () => {
    const product = { id: 'p1', name: 'Кружка' }
    request.mockResolvedValue({ product })

    const result = await createProduct({
      name: 'Кружка',
      description: null,
      price: '499.00',
      imageUrl: null,
      stock: 3,
      isActive: true,
    })

    expect(result).toEqual(product)
    expect(request).toHaveBeenCalledWith({
      url: '/admin/products',
      method: 'POST',
      data: {
        name: 'Кружка',
        description: null,
        price: '499.00',
        imageUrl: null,
        stock: 3,
        isActive: true,
      },
      signal: undefined,
    })
  })

  it('updateProduct кодирует id и патчит частичное тело', async () => {
    request.mockResolvedValue({ product: { id: 'p 1' } })

    await updateProduct('p 1', { stock: 5 })

    expect(request).toHaveBeenCalledWith({
      url: '/admin/products/p%201',
      method: 'PATCH',
      data: { stock: 5 },
      signal: undefined,
    })
  })

  it('deleteProduct вызывает DELETE по товару', async () => {
    request.mockResolvedValue(null)

    await deleteProduct('p1')

    expect(request).toHaveBeenCalledWith({
      url: '/admin/products/p1',
      method: 'DELETE',
      signal: undefined,
    })
  })

  it('updateUserRole отправляет роль в теле PATCH', async () => {
    request.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN' } })

    const user = await updateUserRole('u1', 'ADMIN')

    expect(user).toEqual({ id: 'u1', role: 'ADMIN' })
    expect(request).toHaveBeenCalledWith({
      url: '/admin/users/u1/role',
      method: 'PATCH',
      data: { role: 'ADMIN' },
      signal: undefined,
    })
  })

  it('fetchAdminUsers не передаёт пустой q', async () => {
    request.mockResolvedValue({ items: [], total: 0 })

    await fetchAdminUsers({ limit: 20, offset: 0, q: '' })

    expect(request).toHaveBeenCalledWith({
      url: '/admin/users',
      method: 'GET',
      params: { limit: 20, offset: 0 },
      signal: undefined,
    })
  })

  it('fetchAdminOrders не передаёт пустой статус', async () => {
    request.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    await fetchAdminOrders({ limit: 20, offset: 20 })

    expect(request).toHaveBeenCalledWith({
      url: '/admin/orders',
      method: 'GET',
      params: { limit: 20, offset: 20 },
      signal: undefined,
    })
  })

  it('updateOrderStatus отправляет новый статус', async () => {
    request.mockResolvedValue({ order: { id: 'o1', status: 'SHIPPED' } })

    const order = await updateOrderStatus('o1', 'SHIPPED')

    expect(order).toEqual({ id: 'o1', status: 'SHIPPED' })
    expect(request).toHaveBeenCalledWith({
      url: '/admin/orders/o1/status',
      method: 'PATCH',
      data: { status: 'SHIPPED' },
      signal: undefined,
    })
  })

  it('fetchAdminStats читает /admin/stats', async () => {
    request.mockResolvedValue({
      stats: {
        usersCount: 1,
        productsCount: 2,
        ordersCount: 3,
        revenue: '100.00',
        ordersByStatus: {},
      },
    })

    const stats = await fetchAdminStats()

    expect(stats.ordersCount).toBe(3)
    expect(request).toHaveBeenCalledWith({ url: '/admin/stats', method: 'GET', signal: undefined })
  })
})
