import pg from 'pg'

import { env } from '#/config/env'

/**
 * Пул для connect-pg-simple (таблица `session`).
 * Prisma использует собственный пул внутри PrismaPg, поэтому сессионный
 * пул создаётся отдельно и закрывается при graceful shutdown.
 */
export const sessionPool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
})

export async function closeSessionPool(): Promise<void> {
  await sessionPool.end()
}
