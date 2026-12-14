import { defineConfig, devices } from '@playwright/test'

import { E2E_BASE_URL, E2E_DATABASE_URL } from './e2e/env'

const E2E_FRONTEND_PORT = process.env['E2E_FRONTEND_PORT'] ?? '5173'
const E2E_API_PORT = process.env['E2E_API_PORT'] ?? '3001'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalSetup: './e2e/global-setup.ts',
  reporter: [['list']],
  use: {
    baseURL: E2E_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
        command: 'pnpm --filter @online-store/backend exec tsx src/server.ts',
        url: `http://127.0.0.1:${E2E_API_PORT}/api/v1/health`,
        timeout: 120_000,
        reuseExistingServer: false,
        env: {
          ...process.env,
          NODE_OPTIONS: '--conditions=development',
          NODE_ENV: 'test',
          PORT: E2E_API_PORT,
        HOST: '127.0.0.1',
        DATABASE_URL: E2E_DATABASE_URL,
        SESSION_SECRET: 'e2e-session-secret-at-least-32-characters',
        SESSION_COOKIE_NAME: 'online_store_e2e.sid',
        COOKIE_SECURE: 'false',
        CORS_ORIGIN: E2E_BASE_URL,
        TRUST_PROXY: 'false',
        RATE_LIMIT_ENABLED: 'false',
        LOG_LEVEL: 'warn',
      },
    },
    {
        command: `pnpm --filter @online-store/frontend dev --host 127.0.0.1 --port ${E2E_FRONTEND_PORT} --bypass-lock`,
        url: E2E_BASE_URL,
        timeout: 120_000,
        reuseExistingServer: false,
        env: {
          ...process.env,
          VITE_API_BASE_URL: '/api',
          VITE_API_PROXY_TARGET: `http://127.0.0.1:${E2E_API_PORT}`,
        },
    },
  ],
})
