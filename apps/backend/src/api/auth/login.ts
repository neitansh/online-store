import type { RequestHandler } from 'express'

import { regenerateSession, saveSession } from '#/lib/session'
import { validate, validatedBody } from '#/middleware/validate'
import { loginSchema, type LoginBody } from '#/models/schemas'
import { authenticate } from '#/services/auth.service'

const loginHandler: RequestHandler = async (req, res) => {
  const body = validatedBody<LoginBody>(req)
  const user = await authenticate(body)

  await regenerateSession(req)
  req.session.userId = user.id
  req.session.role = user.role
  await saveSession(req)

  res.status(200).json({ data: { user } })
}

export const POST: RequestHandler[] = [validate({ body: loginSchema }), loginHandler]
