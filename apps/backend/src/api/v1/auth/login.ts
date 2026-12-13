import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { regenerateSession, saveSession } from '#/lib/session'
import { validatedBody, type RouteValidation } from '#/middleware/validate'
import { loginSchema, type LoginBody } from '#/models/schemas'
import { authenticate } from '#/services/auth.service'

const loginHandler: RequestHandler = async (req, res) => {
  const body = validatedBody<LoginBody>(req)
  const user = await authenticate(body)

  await regenerateSession(req)
  req.session.userId = user.id
  req.session.role = user.role
  req.session.createdAt = Date.now()
  req.session.lastSeenAt = req.session.createdAt
  await saveSession(req)

  sendSuccess(res, { user })
}

export const validation: RouteValidation = { POST: { body: loginSchema } }

export const POST: RequestHandler = loginHandler
