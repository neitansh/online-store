import type { Prisma } from '../generated/prisma/client.ts'

export type SessionTx = Prisma.TransactionClient

/**
 * Удаляет все серверные сессии пользователя.
 *
 * Хранилище connect-pg-simple держит данные сессии в json-поле sess, поэтому
 * фильтр идёт по `sess->>'userId'`. Значение передаётся tagged-шаблоном
 * `$executeRaw`: оно уходит отдельным параметром запроса и не склеивается
 * с SQL-текстом (в отличие от `$executeRawUnsafe`).
 *
 * Возвращает число удалённых сессий.
 */
export async function deleteSessionsForUser(client: SessionTx, userId: string): Promise<number> {
  return client.$executeRaw`DELETE FROM "session" WHERE sess->>'userId' = ${userId}`
}
