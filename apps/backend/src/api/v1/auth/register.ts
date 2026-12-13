import type { RequestHandler } from 'express'

import { sendCreated } from '#/lib/http'
import { regenerateSession, saveSession } from '#/lib/session'
import { validatedBody, type RouteValidation } from '#/middleware/validate'
import { registerSchema, type RegisterBody } from '#/models/schemas'
import { register } from '#/services/auth.service'

const registerHandler: RequestHandler = async (req, res) => {
  const body = validatedBody<RegisterBody>(req)
  const user = await register(body)

  await regenerateSession(req)
  req.session.userId = user.id
  req.session.role = user.role
  req.session.createdAt = Date.now()
  req.session.lastSeenAt = req.session.createdAt
  await saveSession(req)

  sendCreated(res, { user })
}

export const validation: RouteValidation = { POST: { body: registerSchema } }

export const POST: RequestHandler = registerHandler
