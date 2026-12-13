import path from 'node:path'

import { config as loadDotenv } from 'dotenv'
import { z } from 'zod'

/**
 * Переменные окружения ищутся относительно рабочей директории backend
 * (`apps/backend`): сначала корневой `.env` монорепозитория, затем локальный.
 * dotenv 18 принимает массив путей и загружает первый существующий.
 */
loadDotenv({
  path: ['../../.env', '.env'].map((candidate) => path.resolve(process.cwd(), candidate)),
  quiet: true,
})

const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1')

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL обязателен'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET должен содержать минимум 32 символа'),
  SESSION_COOKIE_NAME: z.string().min(1).default('online_store.sid'),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(24),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().positive().default(30),
  SESSION_ABSOLUTE_TIMEOUT_HOURS: z.coerce.number().int().positive().default(12),
  COOKIE_SECURE: booleanFromString.default(false),
  CORS_ORIGIN: z.url().default('http://localhost:5173'),
  TRUST_PROXY: booleanFromString.default(false),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  RATE_LIMIT_ENABLED: booleanFromString.default(true),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /** Лимит тела запроса для express.json: только явный формат «100kb»/«1mb». */
  BODY_LIMIT: z
    .string()
    .regex(/^\d{1,4}(kb|mb)$/i, 'BODY_LIMIT: ожидается значение вида 100kb или 1mb')
    .default('100kb'),
})

export type Env = z.infer<typeof envSchema>

/**
 * Placeholder-значения из примеров окружения. В production запуск с ними
 * означает предсказуемый session secret и подделку cookie.
 */
const PLACEHOLDER_SECRETS: readonly RegExp[] = [
  /change[-_]?me/i,
  /local-session-secret/i,
  /test-session-secret/i,
  /at-least-32-chars/i,
  /CHANGE_ME/i,
]

export interface ProductionConfigInput {
  SESSION_SECRET: string
  SESSION_COOKIE_NAME: string
  COOKIE_SECURE: boolean
  TRUST_PROXY: boolean
}

/**
 * Проверки, которые нельзя выразить схемой Zod: они зависят от сочетания
 * значений. Возвращает список проблем, чтобы production падал до старта,
 * а не работал с небезопасной конфигурацией.
 */
export function productionConfigProblems(config: ProductionConfigInput): string[] {
  const problems: string[] = []

  if (PLACEHOLDER_SECRETS.some((pattern) => pattern.test(config.SESSION_SECRET))) {
    problems.push('SESSION_SECRET совпадает с placeholder-значением из примера окружения')
  }

  if (new Set(config.SESSION_SECRET).size < 10) {
    problems.push('SESSION_SECRET недостаточно энтропийный: минимум 10 уникальных символов')
  }

  if (config.SESSION_COOKIE_NAME.startsWith('__Host-') && !config.COOKIE_SECURE) {
    problems.push('SESSION_COOKIE_NAME с префиксом __Host- требует COOKIE_SECURE=true')
  }

  if (config.SESSION_COOKIE_NAME.includes('__Host-') && !config.SESSION_COOKIE_NAME.startsWith('__Host-')) {
    problems.push('Префикс __Host- допустим только в начале имени cookie')
  }

  return problems
}

function failFast(error: z.ZodError): never {
  const details = error.issues
    .map((issue) => `  • ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n')

  process.stderr.write(
    [
      '',
      'Ошибка конфигурации: некорректные переменные окружения.',
      'Проверьте `.env` в корне репозитория (пример — `.env.example`).',
      details,
      '',
    ].join('\n'),
  )

  process.exit(1)
}

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  failFast(parsed.error)
}

export const env: Env = parsed.data

export const isProduction = env.NODE_ENV === 'production'
export const isTest = env.NODE_ENV === 'test'

if (isProduction) {
  const problems = productionConfigProblems(env)

  if (problems.length > 0) {
    process.stderr.write(
      [
        '',
        'Ошибка конфигурации: небезопасная production-конфигурация.',
        ...problems.map((problem) => `  • ${problem}`),
        '',
      ].join('\n'),
    )

    process.exit(1)
  }
}

/**
 * Cookie с префиксом `__Host-` браузер принимает только с Secure, Path=/ и без
 * Domain — ровно так сессия и выставляется. В HTTPS-окружении префикс
 * защищает cookie от подмены с поддомена.
 */
export const sessionCookieName =
  env.COOKIE_SECURE && !env.SESSION_COOKIE_NAME.startsWith('__Host-')
    ? `__Host-${env.SESSION_COOKIE_NAME}`
    : env.SESSION_COOKIE_NAME
