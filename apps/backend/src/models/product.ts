export interface ProductDto {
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

export interface ProductSource {
  id: string
  name: string
  description: string | null
  price: { toFixed(digits: number): string }
  imageUrl: string | null
  stock: number
  isActive: boolean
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
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  }
}
