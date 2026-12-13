import type { RouteLocationRaw, Router } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

const AUTH_PREFIXES = ['/cart', '/checkout', '/orders', '/account'] as const
const ADMIN_PREFIX = '/admin'
const AUTH_PAGES_PREFIX = '/auth'
export const FORBIDDEN_PATH = '/403'
export const LOGIN_PATH = '/auth/login'

function normalizePath(path: string): string {
  if (path.length > 1 && path.endsWith('/')) {
    return path.replace(/\/+$/, '')
  }

  return path
}

export function isAdminRoute(path: string): boolean {
  const normalized = normalizePath(path)
  return normalized === ADMIN_PREFIX || normalized.startsWith(`${ADMIN_PREFIX}/`)
}

export function requiresAuth(path: string): boolean {
  if (isAdminRoute(path)) {
    return true
  }

  const normalized = normalizePath(path)
  return AUTH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  )
}

export function isAuthPage(path: string): boolean {
  const normalized = normalizePath(path)
  return normalized === AUTH_PAGES_PREFIX || normalized.startsWith(`${AUTH_PAGES_PREFIX}/`)
}

/** Открытый редирект запрещён: пускаем только внутренние пути магазина. */
export function safeRedirect(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }

  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null
  }

  if (isAuthPage(value)) {
    return null
  }

  return value
}

export function loginRedirect(fullPath: string): RouteLocationRaw {
  return { path: LOGIN_PATH, query: { redirect: fullPath } }
}

export function installGuards(router: Router): void {
  router.beforeEach(async (to) => {
    const auth = useAuthStore()
    await auth.ensureInitialized()

    if (isAdminRoute(to.path)) {
      if (!auth.isAuthenticated) {
        return loginRedirect(to.fullPath)
      }

      if (!auth.isAdmin) {
        return { path: FORBIDDEN_PATH }
      }

      return true
    }

    if (requiresAuth(to.path) && !auth.isAuthenticated) {
      return loginRedirect(to.fullPath)
    }

    if (isAuthPage(to.path) && auth.isAuthenticated) {
      return { path: safeRedirect(to.query.redirect) ?? '/' }
    }

    return true
  })
}
