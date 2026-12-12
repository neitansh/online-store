import { PrismaPg } from '@prisma/adapter-pg'

import { env } from '#/config/env'
import { PrismaClient } from '../generated/prisma/client.ts'
import { logger } from '#/lib/logger'

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL })

export const prisma = new PrismaClient({ adapter })

export interface DatabasePing {
  status: 'up' | 'down'
  latencyMs: number
}

/**
 * Реальная проверка соединения с БД: `SELECT 1` с замером задержки.
 * Не выбрасывает исключение — health должен уметь отдать 503.
 */
export async function pingDatabase(): Promise<DatabasePing> {
  const startedAt = performance.now()

  try {
    await prisma.$queryRaw`SELECT 1`
    return { status: 'up', latencyMs: Math.round((performance.now() - startedAt) * 100) / 100 }
  } catch (error) {
    logger.error('Проверка соединения с БД не удалась', {
      error: error instanceof Error ? error.message : String(error),
    })
    return { status: 'down', latencyMs: Math.round((performance.now() - startedAt) * 100) / 100 }
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect()
}
