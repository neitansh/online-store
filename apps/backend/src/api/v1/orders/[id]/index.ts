import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { validatedParams, type RouteValidation } from '#/middleware/validate'
import { idParamSchema, type IdParam } from '#/models/schemas'
import { getOrder } from '#/services/order.service'

export const middleware: RequestHandler[] = [requireAuth]

const getOrderHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { id } = validatedParams<IdParam>(req)
  const order = await getOrder(userId, id)

  sendSuccess(res, { order })
}

export const validation: RouteValidation = { GET: { params: idParamSchema } }

export const GET: RequestHandler = getOrderHandler
