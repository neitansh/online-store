import type { RequestHandler } from 'express'

import { validate, validatedQuery } from '#/middleware/validate'
import { productListQuerySchema, type ProductListQuery } from '#/models/schemas'
import { listProducts } from '#/services/product.service'

const listProductsHandler: RequestHandler = async (req, res) => {
  const query = validatedQuery<ProductListQuery>(req)
  const result = await listProducts({
    limit: query.limit,
    offset: query.offset,
    q: query.q,
  })

  res.status(200).json({ data: result })
}

export const GET: RequestHandler[] = [validate({ query: productListQuerySchema }), listProductsHandler]
