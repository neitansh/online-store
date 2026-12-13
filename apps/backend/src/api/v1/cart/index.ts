import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import type { RouteValidation } from '#/middleware/validate'
import { clearCart, getCart } from '#/services/cart.service'

export const middleware: RequestHandler[] = [requireAuth]

const getCartHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  sendSuccess(res, { cart: await getCart(userId) })
}

const clearCartHandler: RequestHandler = async (req, res) => {
  const userId = req.user?.id

  if (!userId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  sendSuccess(res, { cart: await clearCart(userId) })
}

export const validation: RouteValidation = { GET: {}, DELETE: {} }

export const GET: RequestHandler = getCartHandler
export const DELETE: RequestHandler = clearCartHandler
