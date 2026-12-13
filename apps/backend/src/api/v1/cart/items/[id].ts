import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { validatedBody, validatedParams, type RouteValidation } from '#/middleware/validate'
import {
  cartUpdateSchema,
  idParamSchema,
  type CartUpdateBody,
  type IdParam,
} from '#/models/schemas'
import { removeItem, updateItem } from '#/services/cart.service'

export const middleware: RequestHandler[] = [requireAuth]

const updateItemHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { id } = validatedParams<IdParam>(req)
  const body = validatedBody<CartUpdateBody>(req)
  const cart = await updateItem(userId, id, body.quantity)

  sendSuccess(res, { cart })
}

const removeItemHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { id } = validatedParams<IdParam>(req)
  const cart = await removeItem(userId, id)

  sendSuccess(res, { cart })
}

export const validation: RouteValidation = {
  PATCH: { params: idParamSchema, body: cartUpdateSchema },
  DELETE: { params: idParamSchema },
}

export const PATCH: RequestHandler = updateItemHandler
export const DELETE: RequestHandler = removeItemHandler
