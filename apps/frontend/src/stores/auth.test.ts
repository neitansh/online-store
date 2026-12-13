import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/auth.service', () => ({
  fetchCsrfToken: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  fetchMe: vi.fn(),
}))

import { ApiClientError } from '@/lib/api-client-error'
import * as authService from '@/services/auth.service'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'
import type { UserDto } from '@/types/api'

const user: UserDto = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'buyer@example.com',
  role: 'USER',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
}

const credentials = { email: 'buyer@example.com', password: 'password123' }

function apiError(
  options: Partial<ConstructorParameters<typeof ApiClientError>[0]> & {
    status: number
    code: 'UNAUTHENTICATED' | 'INTERNAL_SERVER_ERROR'
  },
): ApiClientError {
  return new ApiClientError({
    status: options.status,
    code: options.code,
    message: options.message ?? 'ошибка',
    requestId: options.requestId ?? null,
    details: null,
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('auth store', () => {
  it('loadMe восстанавливает сессию и выставляет initialized', async () => {
    vi.mocked(authService.fetchMe).mockResolvedValue({ user })
    const store = useAuthStore()

    await store.loadMe()

    expect(store.user).toEqual(user)
    expect(store.isAuthenticated).toBe(true)
    expect(store.isAdmin).toBe(false)
    expect(store.initialized).toBe(true)
    expect(store.error).toBeNull()
  })

  it('loadMe при 401 считает пользователя гостем, а не ошибкой', async () => {
    vi.mocked(authService.fetchMe).mockRejectedValue(
      apiError({ status: 401, code: 'UNAUTHENTICATED', message: 'Требуется авторизация' }),
    )
    const store = useAuthStore()

    await store.loadMe()

    expect(store.user).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(store.initialized).toBe(true)
    expect(store.error).toBeNull()
  })

  it('ensureInitialized делает один запрос при параллельных вызовах', async () => {
    vi.mocked(authService.fetchMe).mockResolvedValue({ user })
    const store = useAuthStore()

    await Promise.all([store.ensureInitialized(), store.ensureInitialized()])
    await store.ensureInitialized()

    expect(authService.fetchMe).toHaveBeenCalledTimes(1)
    expect(store.user).toEqual(user)
  })

  it('login сначала берёт CSRF-cookie, затем сохраняет пользователя', async () => {
    vi.mocked(authService.fetchCsrfToken).mockResolvedValue({ csrfToken: 'token' })
    vi.mocked(authService.login).mockResolvedValue({ user })
    const store = useAuthStore()

    const ok = await store.login(credentials)

    expect(ok).toBe(true)
    expect(authService.fetchCsrfToken).toHaveBeenCalledTimes(1)
    expect(authService.login).toHaveBeenCalledWith(credentials)
    expect(store.user).toEqual(user)
    expect(store.initialized).toBe(true)
  })

  it('login не логинит при ошибке и не раскрывает внутренние детали 5xx', async () => {
    vi.mocked(authService.fetchCsrfToken).mockResolvedValue({ csrfToken: 'token' })
    vi.mocked(authService.login).mockRejectedValue(
      apiError({
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'PrismaClientKnownRequestError at services/auth.service.ts',
        requestId: 'req-42',
      }),
    )
    const store = useAuthStore()

    const ok = await store.login(credentials)

    expect(ok).toBe(false)
    expect(store.user).toBeNull()
    expect(store.error?.message).not.toContain('PrismaClientKnownRequestError')
    expect(store.error?.requestId).toBe('req-42')
  })

  it('register создаёт пользователя через /auth/register', async () => {
    vi.mocked(authService.fetchCsrfToken).mockResolvedValue({ csrfToken: 'token' })
    vi.mocked(authService.register).mockResolvedValue({ user })
    const store = useAuthStore()

    const ok = await store.register(credentials)

    expect(ok).toBe(true)
    expect(authService.register).toHaveBeenCalledWith(credentials)
    expect(store.user).toEqual(user)
  })

  it('logout очищает пользователя и корзину', async () => {
    vi.mocked(authService.fetchMe).mockResolvedValue({ user })
    vi.mocked(authService.logout).mockResolvedValue({ success: true })
    const store = useAuthStore()
    const cart = useCartStore()

    await store.loadMe()
    cart.cart = { items: [], totalQuantity: 0, totalAmount: '0.00' }
    expect(cart.count).toBe(0)

    const ok = await store.logout()

    expect(ok).toBe(true)
    expect(store.user).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(cart.cart).toBeNull()
  })

  it('logout разлогинивает локально, даже если сервер ответил ошибкой', async () => {
    vi.mocked(authService.fetchMe).mockResolvedValue({ user })
    vi.mocked(authService.logout).mockRejectedValue(
      apiError({ status: 503, code: 'INTERNAL_SERVER_ERROR', message: 'down' }),
    )
    const store = useAuthStore()

    await store.loadMe()
    const ok = await store.logout()

    expect(ok).toBe(false)
    expect(store.user).toBeNull()
    expect(store.error).not.toBeNull()
  })
})
