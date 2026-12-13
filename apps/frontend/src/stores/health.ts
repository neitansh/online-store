import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { toApiClientError } from '@/lib/api-client'
import { fetchHealth } from '@/services/health.service'
import type { HealthDatabase, HealthResponse } from '@/services/health.service'
import type { RequestState } from '@/types/request'

export const useHealthStore = defineStore('health', () => {
  const state = ref<RequestState>('idle')
  const data = ref<HealthResponse | null>(null)
  const error = ref<string | null>(null)
  const errorCode = ref<string | null>(null)
  const requestId = ref<string | null>(null)

  const isLoading = computed(() => state.value === 'loading')
  const database = computed<HealthDatabase | null>(() => data.value?.database ?? null)
  const databaseStatus = computed(() => database.value?.status ?? 'unknown')

  async function load(signal?: AbortSignal): Promise<void> {
    state.value = 'loading'
    error.value = null
    errorCode.value = null
    requestId.value = null

    try {
      data.value = await fetchHealth(signal)
      state.value = 'success'
    } catch (caught) {
      const apiError = toApiClientError(caught)
      if (apiError.isCanceled) {
        return
      }

      data.value = null
      error.value = apiError.message
      errorCode.value = apiError.code
      requestId.value = apiError.requestId
      state.value = 'error'
    }
  }

  function reset(): void {
    state.value = 'idle'
    data.value = null
    error.value = null
    errorCode.value = null
    requestId.value = null
  }

  return {
    state,
    data,
    error,
    errorCode,
    requestId,
    isLoading,
    database,
    databaseStatus,
    load,
    reset,
  }
})
