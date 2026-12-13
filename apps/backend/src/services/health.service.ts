import type { RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { sendError, sendSuccess } from '#/lib/http'
import { API_VERSION } from '#/config/app-info'
import type { DatabasePing } from '#/database/prisma'

export type DatabaseCheck = () => Promise<DatabasePing>

/**
 * Health-хендлер с инъекцией проверки БД: 200 при доступной БД,
 * 503 через единый error envelope при недоступной.
 */
export function createHealthHandler(checkDatabase: DatabaseCheck): RequestHandler {
  return async (_req, res) => {
    const database = await checkDatabase()
    const healthy = database.status === 'up'

    const data = {
      status: healthy ? 'ok' : 'degraded',
      database,
      uptime: Math.round(process.uptime() * 100) / 100,
      timestamp: new Date().toISOString(),
      version: API_VERSION,
    }

    if (!healthy) {
      sendError(
        res,
        new AppError(
          503,
          'SERVICE_UNAVAILABLE',
          'Сервис временно недоступен',
          { database: database.status },
        ),
      )
      return
    }

    sendSuccess(res, data)
  }
}
