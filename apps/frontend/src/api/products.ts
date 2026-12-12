import { request } from '@/api/client'

export interface Product {
  id: string
  name: string
  description: string | null
  price: string
  imageUrl: string | null
  stock: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface ProductList {
  items: Product[]
  total: number
}

export function fetchProducts(signal?: AbortSignal): Promise<ProductList> {
  return request<ProductList>('/products', { signal })
}

export function fetchProduct(id: string, signal?: AbortSignal): Promise<Product> {
  return request<Product>(`/products/${encodeURIComponent(id)}`, { signal })
}
