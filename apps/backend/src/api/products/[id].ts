import type { RequestHandler } from 'express'

import { validate, validatedParams } from '#/middleware/validate'
import { idParamSchema, type IdParam } from '#/models/schemas'
import { getProductById } from '#/services/product.service'

const getProductHandler: RequestHandler = async (req, res) => {
  const { id } = validatedParams<IdParam>(req)
  const product = await getProductById(id)

  res.status(200).json({ data: { product } })
}

export const GET: RequestHandler[] = [validate({ params: idParamSchema }), getProductHandler]
