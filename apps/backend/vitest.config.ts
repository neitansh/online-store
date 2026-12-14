import { defineConfig } from 'vitest/config'

/**
 * Интеграционные тесты работают с одной тестовой БД и глобальными инвариантами
 * (например, «последний администратор»). Параллельные файлы создают админов
 * и меняют остатки одновременно, поэтому файлы выполняются последовательно;
 * конкурентность внутри сценариев проверяется через Promise.all.
 */
export default defineConfig({
  test: {
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
})
