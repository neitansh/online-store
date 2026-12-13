import { createHash } from 'node:crypto'

import { prisma } from '#/database/prisma'

/**
 * Окно сброса счётчика. Без окна счётчик рос бы бесконечно, и задержка
 * не уменьшалась бы никогда, даже если попытки были месяц назад.
 */
const WINDOW_MS = 15 * 60_000

/** Потолок задержки: 8 шагов по 150 мс = 1.2 с. */
const MAX_DELAY_STEPS = 8
const DELAY_STEP_MS = 150

const KEY_PREFIX = 'login-fail:'

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/**
 * Ключ счётчика — sha256 от нормализованного email: таблица лимитов не
 * должна хранить адреса в открытом виде. Один и тот же email всегда даёт
 * один и тот же ключ, поэтому счётчик общий для всех инстансов backend.
 */
export function accountThrottleKey(email: string): string {
  const digest = createHash('sha256').update(normalizeEmail(email)).digest('hex')
  return `${KEY_PREFIX}${digest}`
}

export function throttleDelayMs(count: number): number {
  return Math.min(count, MAX_DELAY_STEPS) * DELAY_STEP_MS
}

/**
 * Инкремент счётчика одной атомарной операцией: INSERT ... ON CONFLICT
 * защищает от гонки параллельных попыток, а LEAST ограничивает рост counts
 * сверху. Доступ к таблице «мягких» лимитов намеренно идёт через Prisma
 * raw-запрос, а не через отдельный pg-пул, чтобы не держать второе
 * подключение к БД в сервисном слое.
 */
async function incrementFailures(key: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (key, count, reset_at)
    VALUES (${key}, 1, now() + (${WINDOW_MS} * interval '1 millisecond'))
    ON CONFLICT (key) DO UPDATE SET
      count = CASE
        WHEN rate_limits.reset_at <= now() THEN 1
        ELSE LEAST(rate_limits.count + 1, ${MAX_DELAY_STEPS})
      END,
      reset_at = CASE
        WHEN rate_limits.reset_at <= now() THEN now() + (${WINDOW_MS} * interval '1 millisecond')
        ELSE rate_limits.reset_at
      END
    RETURNING count
  `

  return rows[0]?.count ?? 1
}

async function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return
  }

  await new Promise((resolve) => setTimeout(resolve, ms))
}

export async function readFailureCount(email: string): Promise<number> {
  const row = await prisma.rateLimit.findUnique({
    where: { key: accountThrottleKey(email) },
    select: { count: true },
  })

  return row?.count ?? 0
}

/**
 * Учёт неудачной попытки и пауза перед ответом. Задержка не блокирует
 * аккаунт: злоумышленник может лишь замедлить перебор, но не отключить
 * владельца, поэтому 429 здесь не отдаётся.
 */
export async function penalizeFailedLogin(email: string): Promise<number> {
  const count = await incrementFailures(accountThrottleKey(email))
  const delayMs = throttleDelayMs(count)

  await sleep(delayMs)
  return delayMs
}

export async function clearFailedLogins(email: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key: accountThrottleKey(email) } })
}
