import { execFileSync } from 'node:child_process'

import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, E2E_DATABASE_URL } from './env'

export default function globalSetup(): void {
  const databaseName = new URL(E2E_DATABASE_URL).pathname.replace(/^\//, '')

  // E2E допускает только отдельную БД, чтобы не затронуть рабочую.
  if (databaseName !== 'online_store_e2e') {
    throw new Error(
      `E2E_DATABASE_URL должен указывать на базу online_store_e2e, получено: ${databaseName}`,
    )
  }

  const env = { ...process.env, DATABASE_URL: E2E_DATABASE_URL }

  // Отдельная E2E-БД уже создана; reset не используем, чтобы не
  // запускать разрушительную операцию над БД и сохранить независимость прогонов.
  execFileSync(
    'pnpm',
    ['--filter', '@online-store/backend', 'exec', 'prisma', 'migrate', 'deploy'],
    { cwd: process.cwd(), env, stdio: 'inherit' },
  )
  execFileSync('pnpm', ['--filter', '@online-store/backend', 'db:seed'], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
  })
  execFileSync('pnpm', ['--filter', '@online-store/backend', 'admin:create'], {
    cwd: process.cwd(),
    env: {
      ...env,
      ADMIN_EMAIL: E2E_ADMIN_EMAIL,
      ADMIN_PASSWORD: E2E_ADMIN_PASSWORD,
      ADMIN_UPDATE_PASSWORD: 'true',
    },
    stdio: 'inherit',
  })
}
