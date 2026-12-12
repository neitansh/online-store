import { AppError } from '#/lib/app-error'
import type { ProductDto, ProductListResult } from '#/models/product'
import { toProductDto } from '#/models/product'
import type { ProductQuery } from '#/repositories/product.repository'
import { findActiveById, findActivePage } from '#/repositories/product.repository'

export async function listProducts(query: ProductQuery): Promise<ProductListResult> {
  const { items, total } = await findActivePage(query)

  return {
    items: items.map(toProductDto),
    total,
    limit: query.limit,
    offset: query.offset,
  }
}

export async function getProductById(id: string): Promise<ProductDto> {
  const product = await findActiveById(id)

  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Товар не найден')
  }

  return toProductDto(product)
}
