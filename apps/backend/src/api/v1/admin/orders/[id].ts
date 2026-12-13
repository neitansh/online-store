import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedParams, type RouteValidation } from '#/middleware/validate'
import { idParamSchema, type IdParam } from '#/models/schemas'
import { getAdminOrderById } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const handler: RequestHandler = async (req, res) => {
  const { id } = validatedParams<IdParam>(req)
  sendSuccess(res, { order: await getAdminOrderById(id) })
}

export const validation: RouteValidation = { GET: { params: idParamSchema } }

export const GET: RequestHandler = handler
