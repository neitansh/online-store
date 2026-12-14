<script setup lang="ts">
defineOptions({ name: 'AdminOverviewView' })

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import AdminNav from '@/components/AdminNav.vue'
import UiAlert from '@/components/UiAlert.vue'
import AnimatedNumber from '@/components/ui/AnimatedNumber.vue'
import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { formatMoney, formatQuantity } from '@/lib/money'
import { ORDER_STATUSES, ORDER_STATUS_LABELS } from '@/lib/order-status'
import { fetchAdminStats } from '@/services/admin.service'
import type { AdminStatsDto } from '@/types/api'
import type { RequestState } from '@/types/request'

const stats = ref<AdminStatsDto | null>(null)
const state = ref<RequestState>('idle')
const error = ref<UiError | null>(null)

let controller: AbortController | null = null

const cards = computed(() => {
  if (!stats.value) {
    return []
  }

  return [
    { label: 'Пользователи', value: stats.value.usersCount, format: formatQuantity },
    { label: 'Товары', value: stats.value.productsCount, format: formatQuantity },
    { label: 'Заказы', value: stats.value.ordersCount, format: formatQuantity },
    { label: 'Выручка', value: stats.value.revenue, format: formatMoney },
  ]
})

const statusCounters = computed(() => {
  const source = stats.value?.ordersByStatus ?? {}

  return ORDER_STATUSES.map((status) => ({
    status,
    label: ORDER_STATUS_LABELS[status],
    count: source[status] ?? 0,
  }))
})

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  state.value = 'loading'
  error.value = null

  try {
    stats.value = await fetchAdminStats(controller.signal)
    state.value = 'success'
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled) {
      return
    }

    stats.value = null
    error.value = describeError(caught)
    state.value = 'error'
  }
}

onMounted(load)
onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-col gap-2">
      <h1 class="display text-[clamp(1.35rem,6vw,4rem)]">Админ-панель</h1>
      <p class="text-sm text-steel">Сводка магазина и быстрые переходы к управлению.</p>
    </header>

    <AdminNav />

    <div
      v-if="state === 'loading'"
      class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      aria-busy="true"
    >
      <div v-for="index in 4" :key="index" class="h-24 animate-pulse rounded-none bg-paper-deep"></div>
    </div>

    <UiAlert
      v-else-if="state === 'error' && error"
      title="Статистика недоступна"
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

    <template v-else-if="state === 'success'">
      <dl class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          v-for="card in cards"
          :key="card.label"
          class="rounded-none border border-line bg-paper p-4"
        >
          <dt class="text-xs font-medium tracking-wide text-steel uppercase">
            {{ card.label }}
          </dt>
          <dd class="mt-2 text-2xl font-semibold text-ink"><AnimatedNumber :value="card.value" :format="card.format" /></dd>
        </div>
      </dl>

      <section class="rounded-none border border-line bg-paper p-5">
        <h2 class="text-sm font-semibold text-ink">Заказы по статусам</h2>
        <ul class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <li
            v-for="counter in statusCounters"
            :key="counter.status"
            class="rounded-none bg-paper-deep px-3 py-2 text-sm"
          >
            <p class="text-ink/75">{{ counter.label }}</p>
            <p class="text-lg font-semibold text-ink"><AnimatedNumber :value="counter.count" :format="formatQuantity" /></p>
          </li>
        </ul>
      </section>
    </template>

    <section class="grid gap-3 sm:grid-cols-3">
      <RouterLink
        to="/admin/products"
        class="rounded-none border border-line bg-paper p-4 transition hover:border-copper"
      >
        <p class="font-medium text-ink">Товары</p>
        <p class="mt-1 text-sm text-steel">Создание, изменение, удаление позиций.</p>
      </RouterLink>
      <RouterLink
        to="/admin/orders"
        class="rounded-none border border-line bg-paper p-4 transition hover:border-copper"
      >
        <p class="font-medium text-ink">Заказы</p>
        <p class="mt-1 text-sm text-steel">Просмотр и смена статуса по переходам.</p>
      </RouterLink>
      <RouterLink
        to="/admin/users"
        class="rounded-none border border-line bg-paper p-4 transition hover:border-copper"
      >
        <p class="font-medium text-ink">Пользователи</p>
        <p class="mt-1 text-sm text-steel">Назначение ролей USER и ADMIN.</p>
      </RouterLink>
    </section>
  </div>
</template>
