import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { validatedParams, type RouteValidation } from '#/middleware/validate'
import { idParamSchema, type IdParam } from '#/models/schemas'
import { getProductById } from '#/services/product.service'

const getProductHandler: RequestHandler = async (req, res) => {
  const { id } = validatedParams<IdParam>(req)
  const product = await getProductById(id)

  sendSuccess(res, { product })
}

export const validation: RouteValidation = { GET: { params: idParamSchema } }

export const GET: RequestHandler = getProductHandler
