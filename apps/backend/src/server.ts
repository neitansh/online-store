import type { Server } from 'node:http'

import { createApp } from '#/app'
import { env } from '#/config/env'
import { closeSessionPool } from '#/database/pool'
import { disconnectDatabase } from '#/database/prisma'
import { serializeError } from '#/lib/errors'
import { logger } from '#/lib/logger'

const app = await createApp()

const server: Server = app.listen(env.PORT, env.HOST, () => {
  logger.info({ host: env.HOST, port: env.PORT, env: env.NODE_ENV }, 'Backend запущен')
})

let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return
  }

  shuttingDown = true
  logger.info({ signal }, 'Получен сигнал завершения, останавливаю сервер')

  const forceExit = setTimeout(() => {
    logger.error('Не удалось корректно завершить работу за 10 секунд')
    process.exit(1)
  }, 10_000)

  forceExit.unref()

  server.close(async (error) => {
    if (error) {
      logger.error({ err: serializeError(error) }, 'Ошибка при остановке HTTP-сервера')
    }

    try {
      await disconnectDatabase()
      await closeSessionPool()
      logger.info('Соединения с БД закрыты')
      clearTimeout(forceExit)
      process.exit(error ? 1 : 0)
    } catch (closeError) {
      logger.error({ err: serializeError(closeError) }, 'Ошибка при закрытии соединений с БД')
      process.exit(1)
    }
  })
}

process.on('SIGINT', () => {
  void shutdown('SIGINT')
})

process.on('SIGTERM', () => {
  void shutdown('SIGTERM')
})

process.on('unhandledRejection', (reason) => {
  logger.error({ err: serializeError(reason) }, 'Необработанный unhandledRejection')
  process.exit(1)
})

process.on('uncaughtException', (error) => {
  logger.error({ err: serializeError(error) }, 'Необработанное исключение uncaughtException')
  process.exit(1)
})
