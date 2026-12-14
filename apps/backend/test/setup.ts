/**
 * Изолированное окружение интеграционных тестов.
 *
 * Тесты меняют данные, поэтому запускаются только с TEST_DATABASE_URL,
 * указывающим на отдельную тестовую БД. Dev/prod DATABASE_URL не используется
 * даже как fallback: без явной конфигурации тестовый запуск завершается ошибкой.
 */
import { resolveTestDatabaseUrl } from './test-database.ts'

let testDatabaseUrl: string

try {
  testDatabaseUrl = resolveTestDatabaseUrl(process.env)
} catch (error) {
  process.stderr.write(
    [
      '',
      'Ошибка конфигурации тестовой БД:',
      `  • ${error instanceof Error ? error.message : String(error)}`,
      '  • Укажите TEST_DATABASE_URL на отдельную тестовую БД (например, online_store_test).',
      '',
    ].join('\n'),
  )
  process.exit(1)
}

process.env['DATABASE_URL'] = testDatabaseUrl
process.env['NODE_ENV'] ??= 'test'
process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['COOKIE_SECURE'] ??= 'false'
process.env['RATE_LIMIT_ENABLED'] ??= 'false'
process.env['LOG_LEVEL'] ??= 'error'
