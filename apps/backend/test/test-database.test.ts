import { describe, expect, it } from 'vitest'

import { resolveTestDatabaseUrl } from './test-database.ts'

const VALID = 'postgresql://store:pass@127.0.0.1:5434/online_store_test?schema=public'

describe('защита тестовой базы', () => {
  it('принимает локальную БД с суффиксом _test или _e2e', () => {
    expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: VALID })).toBe(VALID)
    expect(
      resolveTestDatabaseUrl({
        TEST_DATABASE_URL: 'postgresql://store:pass@localhost:5434/online_store_e2e',
      }),
    ).toContain('online_store_e2e')
  })

  it('без TEST_DATABASE_URL не откатывается на DATABASE_URL', () => {
    expect(() =>
      resolveTestDatabaseUrl({
        DATABASE_URL: 'postgresql://store:pass@127.0.0.1:5433/online_store',
      }),
    ).toThrow('TEST_DATABASE_URL не задан')
  })

  it.each([
    'postgresql://store:pass@127.0.0.1:5433/online_store',
    'postgresql://store:pass@127.0.0.1:5433/postgres',
    'postgresql://store:pass@127.0.0.1:5434/production',
    'postgresql://store:pass@example.com:5434/online_store_test',
    'postgresql://store:pass@127.0.0.1:5434/',
    'not-a-url',
  ])('отклоняет опасный или некорректный URL: %s', (url) => {
    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toThrow()
  })
})
