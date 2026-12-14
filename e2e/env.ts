export const E2E_BASE_URL = process.env['E2E_BASE_URL'] ?? 'http://127.0.0.1:5173'

export const E2E_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ??
  'postgresql://store:store_test_password@127.0.0.1:5434/online_store_e2e?schema=public'

export const E2E_ADMIN_EMAIL = process.env['E2E_ADMIN_EMAIL'] ?? 'e2e-admin@example.test'
export const E2E_ADMIN_PASSWORD = process.env['E2E_ADMIN_PASSWORD'] ?? 'E2eAdminPassword-2026!'

export const E2E_USER_PASSWORD = 'E2eUserPassword-2026!'

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}@example.test`
}
