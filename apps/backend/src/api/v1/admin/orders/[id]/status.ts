import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedBody, validatedParams, type RouteValidation } from '#/middleware/validate'
import {
  idParamSchema,
  orderStatusSchema,
  type IdParam,
  type OrderStatusBody,
} from '#/models/schemas'
import { changeOrderStatus } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const handler: RequestHandler = async (req, res) => {
  const actorId = req.user?.id

  if (!actorId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { id } = validatedParams<IdParam>(req)
  const { status } = validatedBody<OrderStatusBody>(req)
  const order = await changeOrderStatus(actorId, id, status)

  sendSuccess(res, { order })
}

export const validation: RouteValidation = {
  PATCH: { params: idParamSchema, body: orderStatusSchema },
}

export const PATCH: RequestHandler = handler
