import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { generateCsrfToken, readCsrfCookie, setCsrfCookie } from '#/middleware/csrf'
import type { RouteValidation } from '#/middleware/validate'

export const validation: RouteValidation = { GET: {} }

export const GET: RequestHandler = (req, res) => {
  const token = readCsrfCookie(req) ?? generateCsrfToken()

  setCsrfCookie(res, token)
  sendSuccess(res, { csrfToken: token })
}
