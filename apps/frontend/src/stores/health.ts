import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { fetchHealth } from '@/api/health'
import type { HealthDatabase, HealthResponse } from '@/api/health'
import { toApiError } from '@/api/client'
import type { RequestState } from '@/types/request'

export const useHealthStore = defineStore('health', () => {
  const state = ref<RequestState>('idle')
  const data = ref<HealthResponse | null>(null)
  const error = ref<string | null>(null)
  const errorCode = ref<string | null>(null)

  const isLoading = computed(() => state.value === 'loading')
  const database = computed<HealthDatabase | null>(() => data.value?.database ?? null)
  const databaseStatus = computed(() => database.value?.status ?? 'unknown')

  async function load(signal?: AbortSignal): Promise<void> {
    state.value = 'loading'
    error.value = null
    errorCode.value = null

    try {
      data.value = await fetchHealth(signal)
      state.value = 'success'
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        return
      }

      const apiError = toApiError(caught)
      data.value = null
      error.value = apiError.message
      errorCode.value = apiError.code
      state.value = 'error'
    }
  }

  function reset(): void {
    state.value = 'idle'
    data.value = null
    error.value = null
    errorCode.value = null
  }

  return {
    state,
    data,
    error,
    errorCode,
    isLoading,
    database,
    databaseStatus,
    load,
    reset,
  }
})
