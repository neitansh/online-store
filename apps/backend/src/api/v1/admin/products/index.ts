import type { RequestHandler } from 'express'

import { buildPagination, sendCreated, sendPaginated } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedBody, validatedQuery, type RouteValidation } from '#/middleware/validate'
import {
  adminProductCreateSchema,
  adminProductListQuerySchema,
  type AdminProductCreateBody,
  type AdminProductListQuery,
} from '#/models/schemas'
import { createAdminProduct, getAdminProducts } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const listHandler: RequestHandler = async (req, res) => {
  const query = validatedQuery<AdminProductListQuery>(req)
  const result = await getAdminProducts({
    limit: query.limit,
    offset: query.offset,
    status: query.status,
    q: query.q,
    category: query.category,
    sort: query.sort,
  })
  const page = Math.floor(result.offset / result.limit) + 1

  sendPaginated(
    res,
    { items: result.items, total: result.total },
    buildPagination(page, result.limit, result.total),
  )
}

const createHandler: RequestHandler = async (req, res) => {
  const input = validatedBody<AdminProductCreateBody>(req)
  const product = await createAdminProduct(input)
  sendCreated(res, { product })
}

export const validation: RouteValidation = {
  GET: { query: adminProductListQuerySchema },
  POST: { body: adminProductCreateSchema },
}

export const GET: RequestHandler = listHandler
export const POST: RequestHandler = createHandler
