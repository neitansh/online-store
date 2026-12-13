import type { RequestHandler } from 'express'

import { buildPagination, sendPaginated } from '#/lib/http'
import { validatedQuery, type RouteValidation } from '#/middleware/validate'
import { productListQuerySchema, type ProductListQuery } from '#/models/schemas'
import { listProducts } from '#/services/product.service'

const listProductsHandler: RequestHandler = async (req, res) => {
  const query = validatedQuery<ProductListQuery>(req)
  const result = await listProducts({
    limit: query.limit,
    offset: query.offset,
    q: query.q,
    sort: query.sort,
    category: query.category,
    brand: query.brand,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    inStock: query.inStock,
  })

  const page = Math.floor(result.offset / result.limit) + 1

  sendPaginated(
    res,
    { items: result.items, total: result.total },
    buildPagination(page, result.limit, result.total),
  )
}

export const validation: RouteValidation = { GET: { query: productListQuerySchema } }

export const GET: RequestHandler = listProductsHandler
