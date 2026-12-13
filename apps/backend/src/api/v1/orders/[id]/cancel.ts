import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { validatedParams, type RouteValidation } from '#/middleware/validate'
import { idParamSchema, noBodySchema, type IdParam } from '#/models/schemas'
import { cancelOrder } from '#/services/order.service'

export const middleware: RequestHandler[] = [requireAuth]

const cancelOrderHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { id } = validatedParams<IdParam>(req)
  const order = await cancelOrder(userId, id)

  sendSuccess(res, { order })
}

export const validation: RouteValidation = { POST: { params: idParamSchema, body: noBodySchema } }

export const POST: RequestHandler = cancelOrderHandler
