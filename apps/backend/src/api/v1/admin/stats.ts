import type { RequestHandler } from 'express'

import { sendSuccess } from '#/lib/http'
import { requireAuth } from '#/middleware/require-auth'
import { requireRole } from '#/middleware/require-role'
import type { RouteValidation } from '#/middleware/validate'
import { getStats } from '#/services/admin.service'

export const middleware: RequestHandler[] = [requireAuth, requireRole('ADMIN')]

const handler: RequestHandler = async (_req, res) => {
  sendSuccess(res, { stats: await getStats() })
}

export const validation: RouteValidation = { GET: {} }

export const GET: RequestHandler = handler
