import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { clearSessionCookie, destroySession } from '#/lib/session'
import type { RouteValidation } from '#/middleware/validate'
import { noBodySchema } from '#/models/schemas'

const logoutHandler: RequestHandler = async (req, res) => {
  if (req.session.userId) {
    await destroySession(req)
  }

  clearSessionCookie(res)
  sendSuccess(res, { success: true })
}

export const validation: RouteValidation = { POST: { body: noBodySchema } }

export const POST: RequestHandler = logoutHandler
