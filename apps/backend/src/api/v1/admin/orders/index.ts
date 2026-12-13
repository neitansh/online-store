import type { RequestHandler } from 'express'

import { buildPagination, sendPaginated } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedQuery, type RouteValidation } from '#/middleware/validate'
import { orderListQuerySchema, type OrderListQuery } from '#/models/schemas'
import { getAdminOrders } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const handler: RequestHandler = async (req, res) => {
  const query = validatedQuery<OrderListQuery>(req)
  const result = await getAdminOrders({
    limit: query.limit,
    offset: query.offset,
    status: query.status,
  })
  const page = Math.floor(result.offset / result.limit) + 1

  sendPaginated(
    res,
    { items: result.items, total: result.total },
    buildPagination(page, result.limit, result.total),
  )
}

export const validation: RouteValidation = { GET: { query: orderListQuerySchema } }

export const GET: RequestHandler = handler
