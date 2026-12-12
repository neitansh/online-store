import type { RequestHandler } from 'express'

import { generateCsrfToken, readCsrfCookie, setCsrfCookie } from '#/middleware/csrf'

export const GET: RequestHandler = (req, res) => {
  const token = readCsrfCookie(req) ?? generateCsrfToken()

  setCsrfCookie(res, token)
  res.status(200).json({ data: { csrfToken: token } })
}
