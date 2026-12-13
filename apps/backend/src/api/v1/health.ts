import type { RequestHandler } from 'express'

import { pingDatabase } from '#/database/prisma'
import { createHealthHandler } from '#/services/health.service'
import type { RouteValidation } from '#/middleware/validate'

export const validation: RouteValidation = { GET: {} }

export const GET: RequestHandler = createHealthHandler(pingDatabase)
