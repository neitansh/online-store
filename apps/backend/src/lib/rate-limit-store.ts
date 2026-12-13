import type { ClientRateLimitInfo, Store } from 'express-rate-limit'

import { sessionPool } from '#/database/pool'

interface RateLimitRow {
  count: number
  reset_at: Date
}

/**
 * PostgreSQL-хранилище счётчиков. Инкремент выполняется одним атомарным
 * INSERT ... ON CONFLICT, поэтому несколько backend-инстансов видят общий лимит.
 */
export class PostgresRateLimitStore implements Store {
  readonly localKeys = false

  constructor(private readonly windowMs: number) {}

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const { rows } = await sessionPool.query<RateLimitRow>(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES ($1, 1, now() + ($2 * interval '1 millisecond'))
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= now()
           THEN now() + ($2 * interval '1 millisecond')
           ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
      [key, this.windowMs],
    )

    const row = rows[0]
    if (!row) {
      throw new Error('PostgresRateLimitStore: increment returned no row')
    }

    return { totalHits: Number(row.count), resetTime: row.reset_at }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const { rows } = await sessionPool.query<RateLimitRow>(
      'SELECT count, reset_at FROM rate_limits WHERE key = $1',
      [key],
    )
    const row = rows[0]
    return row ? { totalHits: Number(row.count), resetTime: row.reset_at } : undefined
  }

  async decrement(key: string): Promise<void> {
    await sessionPool.query(
      'UPDATE rate_limits SET count = GREATEST(count - 1, 0) WHERE key = $1',
      [key],
    )
  }

  async resetKey(key: string): Promise<void> {
    await sessionPool.query('DELETE FROM rate_limits WHERE key = $1', [key])
  }

  async resetAll(): Promise<void> {
    await sessionPool.query('DELETE FROM rate_limits')
  }
}
