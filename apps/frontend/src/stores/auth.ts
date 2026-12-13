import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import * as authService from '@/services/auth.service'
import type { Credentials } from '@/services/auth.service'
import { useCartStore } from '@/stores/cart'
import type { UserDto } from '@/types/api'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserDto | null>(null)
  const initialized = ref(false)
  const loading = ref(false)
  const error = ref<UiError | null>(null)

  let pendingInit: Promise<void> | null = null
  let authRevision = 0

  const isAuthenticated = computed(() => user.value !== null)
  const isAdmin = computed(() => user.value?.role === 'ADMIN')
  const email = computed(() => user.value?.email ?? null)

  async function loadMe(signal?: AbortSignal): Promise<void> {
    const revision = authRevision
    loading.value = true
    error.value = null

    try {
      const response = await authService.fetchMe(signal)
      if (revision !== authRevision) return
      user.value = response.user
    } catch (caught) {
      if (revision !== authRevision) return
      const apiError = toApiClientError(caught)
      if (apiError.isCanceled) return

      user.value = null
      if (apiError.status !== 401 && apiError.code !== 'UNAUTHENTICATED') {
        error.value = describeError(caught)
      }
    } finally {
      if (revision === authRevision) {
        initialized.value = true
        loading.value = false
      }
    }
  }

  /** Сессия переживает reload: guard ждёт эту проверку до перехода. */
  function ensureInitialized(): Promise<void> {
    if (initialized.value) {
      return Promise.resolve()
    }

    if (pendingInit === null) {
      pendingInit = loadMe().finally(() => {
        pendingInit = null
      })
    }

    return pendingInit
  }

  async function authenticate(
    call: (credentials: Credentials) => Promise<{ user: UserDto }>,
    credentials: Credentials,
  ): Promise<boolean> {
    loading.value = true
    error.value = null

    try {
      // CSRF-cookie выставляется только /auth/csrf, без него мутация будет отклонена.
      await authService.fetchCsrfToken()
      const response = await call(credentials)
      authRevision += 1
      user.value = response.user
      initialized.value = true

      return true
    } catch (caught) {
      const apiError = toApiClientError(caught)
      if (!apiError.isCanceled) {
        error.value = describeError(caught)
      }

      return false
    } finally {
      loading.value = false
    }
  }

  function login(credentials: Credentials): Promise<boolean> {
    return authenticate(authService.login, credentials)
  }

  function register(credentials: Credentials): Promise<boolean> {
    return authenticate(authService.register, credentials)
  }

  async function logout(): Promise<boolean> {
    authRevision += 1
    loading.value = true
    error.value = null

    try {
      await authService.logout()
      return true
    } catch (caught) {
      const apiError = toApiClientError(caught)
      if (!apiError.isCanceled) {
        error.value = describeError(caught)
      }

      return false
    } finally {
      user.value = null
      initialized.value = true
      loading.value = false
      useCartStore().reset()
    }
  }

  function clearError(): void {
    error.value = null
  }

  return {
    user,
    initialized,
    loading,
    error,
    isAuthenticated,
    isAdmin,
    email,
    loadMe,
    ensureInitialized,
    login,
    register,
    logout,
    clearError,
  }
})
