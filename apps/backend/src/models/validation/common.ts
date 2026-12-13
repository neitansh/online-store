import { z } from 'zod'

/** Prisma использует `@default(uuid())` — RFC 4122 UUID, а не произвольную строку. */
export const uuidSchema = z.uuid('Некорректный идентификатор')

export const idParamSchema = z.strictObject({ id: uuidSchema })

export type IdParam = z.infer<typeof idParamSchema>

/** Денежное значение: строка с точностью до двух знаков, без float. */
export const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Ожидается число с точностью до копеек')

export function moneyToCents(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
}

const limitQuery = z
  .string()
  .regex(/^\d{1,3}$/, 'limit: целое число от 1 до 100')
  .transform(Number)
  .pipe(z.number().int().min(1).max(100))

const offsetQuery = z
  .string()
  .regex(/^\d{1,7}$/, 'offset: целое число от 0 до 9999999')
  .transform(Number)
  .pipe(z.number().int().min(0).max(9_999_999))

/** Общая форма пагинации: строгий разбор строки без неявной coercion. */
export const paginationShape = {
  limit: limitQuery.default(20),
  offset: offsetQuery.default(0),
} as const

/**
 * Заголовок Idempotency-Key: 8..128 символов ASCII без пробелов.
 * Формат — часть контракта API; бизнес-проверка (наличие) остаётся в сервисе.
 */
export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9._~+/=-]{8,128}$/, 'Idempotency-Key: 8..128 символов [A-Za-z0-9._~+/=-]')

export const idempotencyHeadersSchema = z.strictObject({
  'idempotency-key': idempotencyKeySchema,
})

export type IdempotencyHeaders = z.infer<typeof idempotencyHeadersSchema>

/**
 * Метод не принимает тела: отсутствие body или `{}` допустимы,
 * любое содержимое — неизвестные поля — отклоняется.
 */
export const noBodySchema = z.union([z.undefined(), z.strictObject({})])
