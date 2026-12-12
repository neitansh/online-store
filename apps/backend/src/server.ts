import type { Server } from 'node:http'

import { createApp } from '#/app'
import { env } from '#/config/env'
import { closeSessionPool } from '#/database/pool'
import { disconnectDatabase } from '#/database/prisma'
import { logger } from '#/lib/logger'

const app = await createApp()

const server: Server = app.listen(env.PORT, env.HOST, () => {
  logger.info('Backend запущен', {
    host: env.HOST,
    port: env.PORT,
    env: env.NODE_ENV,
  })
})

let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return
  }

  shuttingDown = true
  logger.info('Получен сигнал завершения, останавливаю сервер', { signal })

  const forceExit = setTimeout(() => {
    logger.error('Не удалось корректно завершить работу за 10 секунд')
    process.exit(1)
  }, 10_000)

  forceExit.unref()

  server.close(async (error) => {
    if (error) {
      logger.error('Ошибка при остановке HTTP-сервера', { error: error.message })
    }

    try {
      await disconnectDatabase()
      await closeSessionPool()
      logger.info('Соединения с БД закрыты')
      clearTimeout(forceExit)
      process.exit(error ? 1 : 0)
    } catch (closeError) {
      logger.error('Ошибка при закрытии соединений с БД', {
        error: closeError instanceof Error ? closeError.message : String(closeError),
      })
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
  logger.error('Необработанный unhandledRejection', {
    reason: reason instanceof Error ? reason.message : String(reason),
  })
  process.exit(1)
})

process.on('uncaughtException', (error) => {
  logger.error('Необработанное исключение uncaughtException', { error: error.message })
  process.exit(1)
})
