import { apiRequest } from '@/lib/api-client'
import type {
  AdminProductInput,
  AdminProductListQuery,
  AdminProductUpdateInput,
  AdminStatsDto,
  AdminUserListDto,
  OrderDto,
  OrderListDto,
  OrderListQuery,
  OrderResponse,
  ProductDto,
  ProductListDto,
  ProductResponse,
  UserDto,
  UserResponse,
  UserRole,
} from '@/types/api'

export interface AdminListQuery {
  limit?: number
  offset?: number
  q?: string
}

function toParams(query: AdminListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {}

  if (query.limit !== undefined) params.limit = query.limit
  if (query.offset !== undefined) params.offset = query.offset
  if (query.q !== undefined && query.q.length > 0) params.q = query.q

  return params
}

export function fetchAdminProducts(
  query: AdminProductListQuery = {},
  signal?: AbortSignal,
): Promise<ProductListDto> {
  const params: Record<string, string | number> = {}

  if (query.limit !== undefined) params.limit = query.limit
  if (query.offset !== undefined) params.offset = query.offset
  if (query.status !== undefined) params.status = query.status
  if (query.q !== undefined && query.q.length > 0) params.q = query.q

  return apiRequest<ProductListDto>({ url: '/admin/products', method: 'GET', params, signal })
}

export async function fetchAdminProduct(
  id: string,
  signal?: AbortSignal,
): Promise<ProductDto> {
  const response = await apiRequest<ProductResponse>({
    url: `/admin/products/${encodeURIComponent(id)}`,
    method: 'GET',
    signal,
  })

  return response.product
}

export async function createProduct(
  input: AdminProductInput,
  signal?: AbortSignal,
): Promise<ProductResponse['product']> {
  const response = await apiRequest<ProductResponse>({
    url: '/admin/products',
    method: 'POST',
    data: input,
    signal,
  })

  return response.product
}

export async function updateProduct(
  id: string,
  input: AdminProductUpdateInput,
  signal?: AbortSignal,
): Promise<ProductResponse['product']> {
  const response = await apiRequest<ProductResponse>({
    url: `/admin/products/${encodeURIComponent(id)}`,
    method: 'PATCH',
    data: input,
    signal,
  })

  return response.product
}

export async function deleteProduct(id: string, signal?: AbortSignal): Promise<void> {
  await apiRequest<unknown>({
    url: `/admin/products/${encodeURIComponent(id)}`,
    method: 'DELETE',
    signal,
  })
}

export function fetchAdminUsers(
  query: AdminListQuery = {},
  signal?: AbortSignal,
): Promise<AdminUserListDto> {
  return apiRequest<AdminUserListDto>({
    url: '/admin/users',
    method: 'GET',
    params: toParams(query),
    signal,
  })
}

export async function updateUserRole(
  id: string,
  role: UserRole,
  signal?: AbortSignal,
): Promise<UserDto> {
  const response = await apiRequest<UserResponse>({
    url: `/admin/users/${encodeURIComponent(id)}/role`,
    method: 'PATCH',
    data: { role },
    signal,
  })

  return response.user
}

export function fetchAdminOrders(
  query: OrderListQuery = {},
  signal?: AbortSignal,
): Promise<OrderListDto> {
  const params: Record<string, string | number> = {}

  if (query.limit !== undefined) params.limit = query.limit
  if (query.offset !== undefined) params.offset = query.offset
  if (query.status !== undefined) params.status = query.status

  return apiRequest<OrderListDto>({ url: '/admin/orders', method: 'GET', params, signal })
}

export async function fetchAdminOrder(id: string, signal?: AbortSignal): Promise<OrderDto> {
  const response = await apiRequest<OrderResponse>({
    url: `/admin/orders/${encodeURIComponent(id)}`,
    method: 'GET',
    signal,
  })

  return response.order
}

export async function updateOrderStatus(
  id: string,
  status: OrderDto['status'],
  signal?: AbortSignal,
): Promise<OrderDto> {
  const response = await apiRequest<OrderResponse>({
    url: `/admin/orders/${encodeURIComponent(id)}/status`,
    method: 'PATCH',
    data: { status },
    signal,
  })

  return response.order
}

export async function fetchAdminStats(signal?: AbortSignal): Promise<AdminStatsDto> {
  const response = await apiRequest<{ stats: AdminStatsDto }>({
    url: '/admin/stats',
    method: 'GET',
    signal,
  })

  return response.stats
}
