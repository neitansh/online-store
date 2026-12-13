import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { validatedBody, type RouteValidation } from '#/middleware/validate'
import { cartAddSchema, type CartAddBody } from '#/models/schemas'
import { addItem } from '#/services/cart.service'

export const middleware: RequestHandler[] = [requireAuth]

const addItemHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const body = validatedBody<CartAddBody>(req)
  const cart = await addItem(userId, body.productId, body.quantity)

  sendSuccess(res, { cart })
}

export const validation: RouteValidation = { POST: { body: cartAddSchema } }

export const POST: RequestHandler = addItemHandler
