import type { RequestHandler } from 'express'

import { clearSessionCookie, destroySession } from '#/lib/session'

export const POST: RequestHandler = async (req, res) => {
  if (req.session.userId) {
    await destroySession(req)
  }

  clearSessionCookie(res)
  res.status(200).json({ data: { success: true } })
}
