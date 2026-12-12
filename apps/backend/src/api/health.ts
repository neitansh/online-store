import type { RequestHandler } from 'express'

import { pingDatabase } from '#/database/prisma'
import { createHealthHandler } from '#/services/health.service'

export const GET: RequestHandler = createHealthHandler(pingDatabase)
