import type { RequestHandler } from 'express'

import { API_VERSION } from '#/config/app-info'
import type { DatabasePing } from '#/database/prisma'

export type DatabaseCheck = () => Promise<DatabasePing>

/**
 * Health-хендлер с инъекцией проверки БД: позволяет тестировать 200/503
 * без реального соединения и переиспользовать обработчик в файловом маршруте.
 */
export function createHealthHandler(checkDatabase: DatabaseCheck): RequestHandler {
  return async (_req, res) => {
    const database = await checkDatabase()
    const healthy = database.status === 'up'

    res.status(healthy ? 200 : 503).json({
      data: {
        status: healthy ? 'ok' : 'degraded',
        database,
        uptime: Math.round(process.uptime() * 100) / 100,
        timestamp: new Date().toISOString(),
        version: API_VERSION,
      },
    })
  }
}
