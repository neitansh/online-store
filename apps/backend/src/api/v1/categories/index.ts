import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { listCategories } from '#/services/catalog.service'
import type { RouteValidation } from '#/middleware/validate'

export const validation: RouteValidation = { GET: {} }

export const GET: RequestHandler = async (_req, res) => {
  sendSuccess(res, { items: await listCategories() })
}
