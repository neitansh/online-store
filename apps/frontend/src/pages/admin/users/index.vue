<script setup lang="ts">
defineOptions({ name: 'AdminUsersView' })

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import AdminNav from '@/components/AdminNav.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import UiPagination from '@/components/UiPagination.vue'
import UiSelect from '@/components/ui/UiSelect.vue'
import { toApiClientError } from '@/lib/api-client'
import { formatDate } from '@/lib/date'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { fetchAdminUsers, updateUserRole } from '@/services/admin.service'
import { useAuthStore } from '@/stores/auth'
import type { UserDto, UserRole } from '@/types/api'
import type { RequestState } from '@/types/request'

const PAGE_SIZE = 20

const auth = useAuthStore()
const { user: currentUser } = storeToRefs(auth)

const users = ref<UserDto[]>([])
const total = ref(0)
const page = ref(1)
const state = ref<RequestState>('idle')
const error = ref<UiError | null>(null)
const actionError = ref<UiError | null>(null)
const pendingId = ref<string | null>(null)
const draftRoles = ref<Record<string, UserRole>>({})
const roleOptions = [{ value: 'USER', label: 'USER' }, { value: 'ADMIN', label: 'ADMIN' }]

let controller: AbortController | null = null

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const isLoading = computed(() => state.value === 'loading')
const isInitialLoading = computed(() => isLoading.value && users.value.length === 0)

function draftRole(user: UserDto): UserRole {
  return draftRoles.value[user.id] ?? user.role
}

function setDraftRole(user: UserDto, value: string): void {
  setDraft(user, value as UserRole)
}

function setDraft(user: UserDto, role: UserRole): void {
  draftRoles.value = { ...draftRoles.value, [user.id]: role }
}

function isSelf(user: UserDto): boolean {
  return currentUser.value?.id === user.id
}

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  state.value = 'loading'
  error.value = null
  draftRoles.value = {}

  try {
    const result = await fetchAdminUsers(
      { limit: PAGE_SIZE, offset: (page.value - 1) * PAGE_SIZE },
      controller.signal,
    )

    users.value = result.items
    total.value = result.total
    state.value = 'success'
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled) {
      return
    }

    users.value = []
    total.value = 0
    error.value = describeError(caught)
    state.value = 'error'
  }
}

async function applyRole(user: UserDto): Promise<void> {
  const role = draftRole(user)
  if (role === user.role || pendingId.value !== null) {
    return
  }

  pendingId.value = user.id
  actionError.value = null

  try {
    const updated = await updateUserRole(user.id, role)
    users.value = users.value.map((item) => (item.id === updated.id ? updated : item))
    const nextDrafts = { ...draftRoles.value }
    delete nextDrafts[user.id]
    draftRoles.value = nextDrafts
  } catch (caught) {
    actionError.value = describeError(caught)
  } finally {
    pendingId.value = null
  }
}

async function changePage(next: number): Promise<void> {
  page.value = next
  await load()
}

onMounted(load)
onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="display text-[clamp(1.35rem,6vw,4rem)]">Пользователи</h1>
      <p class="text-sm text-steel">Всего: {{ total }}</p>
    </header>

    <AdminNav />

    <UiAlert
      v-if="actionError"
      title="Роль не изменена"
      :message="actionError.message"
      :code="actionError.code"
      :request-id="actionError.requestId"
    />

    <div v-if="isInitialLoading" class="space-y-3" aria-busy="true">
      <div v-for="index in 4" :key="index" class="h-14 animate-pulse rounded-none bg-paper-deep"></div>
    </div>

    <UiAlert
      v-else-if="state === 'error' && error"
      title="Список пользователей не загрузился"
      :message="error.message"
      :code="error.code"
      :request-id="error.requestId"
    >
      <button
        type="button"
        class="min-h-11 rounded-none bg-error px-3 py-1.5 text-sm font-medium text-white transition hover:bg-error/85"
        @click="load"
      >
        Повторить
      </button>
    </UiAlert>

    <UiEmpty
      v-else-if="state === 'success' && users.length === 0"
      title="Пользователей нет"
      description="Пока никто не зарегистрировался."
    />

    <template v-else-if="users.length > 0">
      <ul class="divide-y divide-line rounded-none border border-line bg-paper" :aria-busy="isLoading">
        <li v-for="user in users" :key="user.id" class="flex flex-col gap-3 p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="break-all text-sm font-medium text-ink">
              {{ user.email }}
              <span v-if="isSelf(user)" class="text-xs text-steel">(вы)</span>
            </span>
            <span class="text-xs text-steel">
              Создан {{ formatDate(user.createdAt) }} · {{ user.role }}
            </span>
          </div>

          <div class="flex w-full items-center gap-2 sm:w-auto">
            <UiSelect
              class="min-w-0 flex-1 sm:flex-none"
              :model-value="draftRole(user)"
              :options="roleOptions"
              variant="compact"
              :disabled="isSelf(user) || pendingId === user.id"
              :label="`Роль пользователя ${user.email}`"
              @update:model-value="setDraftRole(user, $event)"
            />

            <button
              type="button"
              class="min-h-11 min-w-28 justify-center whitespace-nowrap rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:border-copper hover:text-copper disabled:opacity-45 lg:min-h-0"
              :disabled="isSelf(user) || draftRole(user) === user.role || pendingId === user.id"
              @click="applyRole(user)"
            >
              {{ pendingId === user.id ? 'Сохраняем…' : 'Применить' }}
            </button>
          </div>
        </li>
      </ul>

      <UiPagination
        :page="page"
        :total-pages="totalPages"
        :disabled="isLoading"
        @change="changePage"
      />
    </template>
  </div>
</template>
