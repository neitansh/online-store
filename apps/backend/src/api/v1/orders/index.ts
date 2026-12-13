import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { buildPagination, sendCreated, sendPaginated, sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { validatedHeaders, validatedQuery, type RouteValidation } from '#/middleware/validate'
import {
  idempotencyHeadersSchema,
  noBodySchema,
  orderListQuerySchema,
  type IdempotencyHeaders,
  type OrderListQuery,
} from '#/models/schemas'
import { createOrder, listOrders } from '#/services/order.service'

export const middleware: RequestHandler[] = [requireAuth]

const listOrdersHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const query = validatedQuery<OrderListQuery>(req)
  const result = await listOrders(userId, query)
  const page = Math.floor(result.offset / result.limit) + 1

  sendPaginated(res, result, buildPagination(page, result.limit, result.total))
}

const createOrderHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { 'idempotency-key': idempotencyKey } = validatedHeaders<IdempotencyHeaders>(req)
  const result = await createOrder(userId, idempotencyKey)

  if (result.created) {
    sendCreated(res, { order: result.order })
    return
  }

  sendSuccess(res, { order: result.order })
}

export const validation: RouteValidation = {
  GET: { query: orderListQuerySchema },
  POST: { headers: idempotencyHeadersSchema, body: noBodySchema },
}

export const GET: RequestHandler = listOrdersHandler
export const POST: RequestHandler = createOrderHandler
