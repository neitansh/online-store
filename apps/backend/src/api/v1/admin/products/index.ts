import type { RequestHandler } from 'express'

import { sendCreated } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedBody, type RouteValidation } from '#/middleware/validate'
import { adminProductCreateSchema, type AdminProductCreateBody } from '#/models/schemas'
import { createAdminProduct } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const handler: RequestHandler = async (req, res) => {
  const input = validatedBody<AdminProductCreateBody>(req)
  const product = await createAdminProduct(input)
  sendCreated(res, { product })
}

export const validation: RouteValidation = { POST: { body: adminProductCreateSchema } }

export const POST: RequestHandler = handler
