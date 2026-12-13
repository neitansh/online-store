import { apiRequest } from '@/lib/api-client'
import type { ProductListDto, ProductListQuery, ProductResponse } from '@/types/api'

export function fetchProducts(
  query: ProductListQuery = {},
  signal?: AbortSignal,
): Promise<ProductListDto> {
  const params: Record<string, string | number> = {}

  if (query.limit !== undefined) params.limit = query.limit
  if (query.offset !== undefined) params.offset = query.offset
  if (query.q !== undefined && query.q.length > 0) params.q = query.q
  if (query.sort !== undefined) params.sort = query.sort
  if (query.category !== undefined) params.category = query.category
  if (query.brand !== undefined) params.brand = query.brand
  if (query.minPrice !== undefined) params.minPrice = query.minPrice
  if (query.maxPrice !== undefined) params.maxPrice = query.maxPrice
  if (query.inStock !== undefined) params.inStock = String(query.inStock)

  return apiRequest<ProductListDto>({ url: '/products', method: 'GET', params, signal })
}

export async function fetchProduct(
  id: string,
  signal?: AbortSignal,
): Promise<ProductResponse['product']> {
  const response = await apiRequest<ProductResponse>({
    url: `/products/${encodeURIComponent(id)}`,
    method: 'GET',
    signal,
  })

  return response.product
}
