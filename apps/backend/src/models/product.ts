import type { ProductCategory } from './catalog.ts'

export interface ProductDto {
  id: string
  name: string
  description: string | null
  price: string
  imageUrl: string | null
  stock: number
  isActive: boolean
  category: ProductCategory
  brand: string | null
  tagline: string | null
  specs: Record<string, string> | null
  isFeatured: boolean
  createdAt: string
  updatedAt: string
}

export interface ProductSource {
  id: string
  name: string
  description: string | null
  price: { toFixed(digits: number): string }
  imageUrl: string | null
  stock: number
  isActive: boolean
  category: string
  brand: string | null
  tagline: string | null
  specs: unknown
  isFeatured: boolean
  createdAt: Date
  updatedAt: Date
}

export interface ProductListResult {
  items: ProductDto[]
  total: number
  limit: number
  offset: number
}

export function toProductDto(product: ProductSource): ProductDto {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    price: product.price.toFixed(2),
    imageUrl: product.imageUrl,
    stock: product.stock,
    isActive: product.isActive,
    category: product.category as ProductCategory,
    brand: product.brand,
    tagline: product.tagline,
    specs: (product.specs ?? null) as Record<string, string> | null,
    isFeatured: product.isFeatured,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  }
}
