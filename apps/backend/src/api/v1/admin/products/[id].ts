import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedBody, validatedParams, type RouteValidation } from '#/middleware/validate'
import {
  adminProductUpdateSchema,
  idParamSchema,
  type AdminProductUpdateBody,
  type IdParam,
} from '#/models/schemas'
import {
  deleteAdminProduct,
  getProductsForAdmin,
  updateAdminProduct,
} from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const getHandler: RequestHandler = async (req, res) => {
  const { id } = validatedParams<IdParam>(req)
  const product = await getProductsForAdmin(id)
  sendSuccess(res, { product })
}

const updateHandler: RequestHandler = async (req, res) => {
  const { id } = validatedParams<IdParam>(req)
  const input = validatedBody<AdminProductUpdateBody>(req)
  const product = await updateAdminProduct(id, input)
  sendSuccess(res, { product })
}

const deleteHandler: RequestHandler = async (req, res) => {
  const { id } = validatedParams<IdParam>(req)
  const product = await deleteAdminProduct(id)
  sendSuccess(res, { product })
}

export const validation: RouteValidation = {
  GET: { params: idParamSchema },
  PATCH: { params: idParamSchema, body: adminProductUpdateSchema },
  DELETE: { params: idParamSchema },
}

export const GET: RequestHandler = getHandler
export const PATCH: RequestHandler = updateHandler
export const DELETE: RequestHandler = deleteHandler
