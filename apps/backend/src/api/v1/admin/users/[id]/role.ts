import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import { validatedBody, validatedParams, type RouteValidation } from '#/middleware/validate'
import { adminRoleSchema, idParamSchema, type AdminRoleBody, type IdParam } from '#/models/schemas'
import { changeUserRole } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const handler: RequestHandler = async (req, res) => {
  const actorId = req.user?.id

  if (!actorId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Требуется авторизация')
  }

  const { id } = validatedParams<IdParam>(req)
  const { role } = validatedBody<AdminRoleBody>(req)
  const user = await changeUserRole(actorId, id, role)

  sendSuccess(res, { user })
}

export const validation: RouteValidation = {
  PATCH: { params: idParamSchema, body: adminRoleSchema },
}

export const PATCH: RequestHandler = handler
