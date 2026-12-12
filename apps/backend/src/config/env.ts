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
  COOKIE_SECURE: booleanFromString.default(false),
  CORS_ORIGIN: z.url().default('http://localhost:5173'),
  TRUST_PROXY: booleanFromString.default(false),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

export type Env = z.infer<typeof envSchema>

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
