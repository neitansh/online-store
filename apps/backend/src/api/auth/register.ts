import type { RequestHandler } from 'express'

import { regenerateSession, saveSession } from '#/lib/session'
import { validate, validatedBody } from '#/middleware/validate'
import { registerSchema, type RegisterBody } from '#/models/schemas'
import { register } from '#/services/auth.service'

const registerHandler: RequestHandler = async (req, res) => {
  const body = validatedBody<RegisterBody>(req)
  const user = await register(body)

  await regenerateSession(req)
  req.session.userId = user.id
  req.session.role = user.role
  await saveSession(req)

  res.status(201).json({ data: { user } })
}

export const POST: RequestHandler[] = [validate({ body: registerSchema }), registerHandler]
