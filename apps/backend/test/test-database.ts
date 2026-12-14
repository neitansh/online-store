import { URL } from 'node:url'

const allowedHosts = new Set(['127.0.0.1', 'localhost', '::1', 'postgres-test'])
const forbiddenDatabaseNames = new Set(['online_store', 'postgres', 'template0', 'template1'])

/**
 * Возвращает URL изолированной тестовой БД или бросает понятную ошибку.
 * Dev/prod `DATABASE_URL` не используется как fallback.
 */
export function resolveTestDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const testDatabaseUrl = env['TEST_DATABASE_URL']?.trim()

  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL не задан. Использование DATABASE_URL запрещено.')
  }

  let parsed: URL
  try {
    parsed = new URL(testDatabaseUrl)
  } catch {
    throw new Error('TEST_DATABASE_URL не является корректным URL.')
  }

  const databaseName = parsed.pathname.replace(/^\//, '')
  if (!databaseName) {
    throw new Error('В TEST_DATABASE_URL не указано имя базы данных.')
  }

  if (!/(?:^|_)test(?:$|_)|_e2e$/.test(databaseName)) {
    throw new Error(
      `База «${databaseName}» не похожа на тестовую: имя должно содержать _test или оканчиваться на _e2e.`,
    )
  }

  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(
      `Хост «${parsed.hostname}» не разрешён для тестов. Допустимы только локальные тестовые адреса.`,
    )
  }

  if (forbiddenDatabaseNames.has(databaseName)) {
    throw new Error(
      `База «${databaseName}» зарезервирована для разработки/служебных нужд и запрещена для тестов.`,
    )
  }

  return testDatabaseUrl
}
