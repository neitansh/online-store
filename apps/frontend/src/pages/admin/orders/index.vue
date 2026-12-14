<script setup lang="ts">
defineOptions({ name: 'AdminOrdersView' })

import { computed, onBeforeUnmount, ref } from 'vue'
import { RouterLink } from 'vue-router'

import AdminNav from '@/components/AdminNav.vue'
import OrderStatusBadge from '@/components/OrderStatusBadge.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import UiPagination from '@/components/UiPagination.vue'
import UiSelect from '@/components/ui/UiSelect.vue'
import { toApiClientError } from '@/lib/api-client'
import { formatDateTime } from '@/lib/date'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { formatMoney } from '@/lib/money'
import { ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_STATUS_TRANSITIONS } from '@/lib/order-status'
import { fetchAdminOrders, updateOrderStatus } from '@/services/admin.service'
import type { OrderDto, OrderStatus } from '@/types/api'
import type { RequestState } from '@/types/request'

const PAGE_SIZE = 20

const orders = ref<OrderDto[]>([])
const total = ref(0)
const page = ref(1)
const statusFilter = ref<OrderStatus | ''>('')
const state = ref<RequestState>('idle')
const error = ref<UiError | null>(null)
const actionError = ref<UiError | null>(null)
const pendingId = ref<string | null>(null)
const leavingId = ref<string | null>(null)
const enteringId = ref<string | null>(null)
const hasLoadedOnce = ref(false)
const contentKey = ref(0)
const confirmId = ref<string | null>(null)
const drafts = ref<Record<string, OrderStatus>>({})
const filterOptions = [{ value: '', label: 'Все статусы' }, ...ORDER_STATUSES.map((status) => ({ value: status, label: ORDER_STATUS_LABELS[status] }))]

let controller: AbortController | null = null

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const isLoading = computed(() => state.value === 'loading')
const isInitialLoading = computed(() => !hasLoadedOnce.value && error.value === null)

function allowedStatuses(order: OrderDto): OrderStatus[] {
  return [...ORDER_STATUS_TRANSITIONS[order.status]]
}

function draftStatus(order: OrderDto): OrderStatus {
  return drafts.value[order.id] ?? allowedStatuses(order)[0] ?? order.status
}

function statusOptions(statuses: readonly OrderStatus[]) {
  return statuses.map((status) => ({ value: status, label: ORDER_STATUS_LABELS[status] }))
}

function setDraftValue(order: OrderDto, value: string): void {
  setDraft(order, value as OrderStatus)
}

function setDraft(order: OrderDto, status: OrderStatus): void {
  drafts.value = { ...drafts.value, [order.id]: status }
  if (status !== 'CANCELLED') {
    confirmId.value = null
  }
}

function requestApply(order: OrderDto): void {
  const next = draftStatus(order)
  if (next === order.status) {
    return
  }

  if (next === 'CANCELLED') {
    confirmId.value = order.id
    return
  }

  void applyStatus(order, next)
}

async function applyStatus(order: OrderDto, status: OrderStatus): Promise<void> {
  if (pendingId.value !== null) {
    return
  }

  pendingId.value = order.id
  actionError.value = null

  try {
    const updated = await updateOrderStatus(order.id, status)
    leavingId.value = order.id
    await new Promise((resolve) => window.setTimeout(resolve, 170))

    if (statusFilter.value && statusFilter.value !== updated.status) {
      orders.value = orders.value.filter((item) => item.id !== updated.id)
      total.value = Math.max(0, total.value - 1)
    } else {
      orders.value = orders.value.map((item) => (item.id === updated.id ? updated : item))
      enteringId.value = updated.id
      window.setTimeout(() => {
        if (enteringId.value === updated.id) enteringId.value = null
      }, 280)
    }

    const nextDrafts = { ...drafts.value }
    delete nextDrafts[order.id]
    drafts.value = nextDrafts
    confirmId.value = null
  } catch (caught) {
    actionError.value = describeError(caught)
  } finally {
    leavingId.value = null
    pendingId.value = null
  }
}

async function load(): Promise<void> {
  controller?.abort()
  const request = new AbortController()
  controller = request
  state.value = 'loading'
  error.value = null
  drafts.value = {}
  confirmId.value = null

  try {
    const result = await fetchAdminOrders(
      {
        limit: PAGE_SIZE,
        offset: (page.value - 1) * PAGE_SIZE,
        status: statusFilter.value === '' ? undefined : statusFilter.value,
      },
      request.signal,
    )
    if (request.signal.aborted) return

    orders.value = result.items
    total.value = result.total
    state.value = 'success'
    hasLoadedOnce.value = true
    contentKey.value += 1
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled) return

    orders.value = []
    total.value = 0
    error.value = describeError(caught)
    state.value = 'error'
  }
}

async function changeFilter(value: string): Promise<void> {
  statusFilter.value = ORDER_STATUSES.includes(value as OrderStatus) ? (value as OrderStatus) : ''
  page.value = 1
  await load()
}

async function changePage(next: number): Promise<void> {
  page.value = next
  await load()
}

onBeforeUnmount(() => {
  controller?.abort()
})

void load()
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div class="flex flex-col gap-2">
        <h1 class="display text-[clamp(1.35rem,6vw,4rem)]">Заказы</h1>
        <p class="text-sm text-steel">Всего: {{ total }}</p>
      </div>

      <div class="flex flex-col gap-1 text-sm">
        <span class="font-medium text-ink">Статус</span>
        <UiSelect :model-value="statusFilter" :options="filterOptions" variant="compact" label="Статус" @update:model-value="changeFilter" />
      </div>
    </header>

    <AdminNav />

    <UiAlert
      v-if="actionError"
      title="Статус не изменён"
      :message="actionError.message"
      :code="actionError.code"
      :request-id="actionError.requestId"
    />

    <div v-if="isInitialLoading" class="space-y-3" aria-busy="true">
      <div v-for="index in 4" :key="index" class="h-16 animate-pulse rounded-none bg-paper-deep"></div>
    </div>

    <UiAlert
      v-else-if="state === 'error' && error"
      title="Заказы не загрузились"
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

    <Transition v-else name="order-content" mode="out-in" appear>
      <div :key="contentKey">
        <UiEmpty
          v-if="orders.length === 0"
          title="Заказов нет"
          description="Под выбранный фильтр заказы не найдены."
        />

        <template v-else>
      <ul class="divide-y divide-line rounded-none border border-line bg-paper" :aria-busy="isLoading">
        <li v-for="order in orders" :key="order.id" class="order-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 sm:flex sm:flex-wrap" :class="{ 'order-row--leaving': leavingId === order.id, 'order-row--entering': enteringId === order.id }">
          <div class="col-span-2 flex min-w-0 flex-col sm:flex-1">
            <span class="truncate font-mono text-xs text-steel" :title="order.id">№ {{ order.id }}</span>
            <span class="text-sm text-ink">
              {{ formatDateTime(order.createdAt) }} · позиций: {{ order.itemCount }}
            </span>
          </div>

          <span class="inline-flex justify-self-start sm:min-w-[104px]" aria-live="polite">
            <Transition name="order-status" mode="out-in">
              <OrderStatusBadge :key="order.status" :status="order.status" />
            </Transition>
          </span>

          <span class="whitespace-nowrap text-right text-sm font-semibold text-ink sm:w-28">
            {{ formatMoney(order.totalAmount) }}
          </span>

          <div v-if="allowedStatuses(order).length > 0" class="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1">
            <UiSelect
              class="min-w-0 flex-1 sm:flex-none"
              :model-value="draftStatus(order)"
              :options="statusOptions(allowedStatuses(order))"
              variant="compact"
              :disabled="pendingId === order.id"
              :label="`Новый статус заказа ${order.id}`"
              @update:model-value="setDraftValue(order, $event)"
            />

            <template v-if="confirmId === order.id">
              <button
                type="button"
                class="min-h-11 rounded-none bg-error px-3 py-1.5 text-xs font-medium text-white transition hover:bg-error/85 lg:min-h-0"
                :disabled="pendingId === order.id"
                @click="applyStatus(order, 'CANCELLED')"
              >
                {{ pendingId === order.id ? 'Отменяем…' : 'Точно отменить' }}
              </button>
              <button
                type="button"
                class="min-h-11 rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-paper-deep lg:min-h-0"
                @click="confirmId = null"
              >
                Нет
              </button>
            </template>
            <button
              v-else
              type="button"
              class="min-h-11 rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:border-copper hover:text-copper lg:min-h-0"
              :disabled="pendingId === order.id"
              @click="requestApply(order)"
            >
              {{ pendingId === order.id ? 'Сохраняем…' : 'Применить' }}
            </button>
          </div>
          <span v-else class="col-span-2 text-xs text-steel sm:col-span-1">Переходы недоступны</span>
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
    </Transition>

    <p class="text-xs text-steel">
      Статусы заказов меняются по доступным переходам;
      <RouterLink to="/admin" class="inline-flex min-h-11 items-center underline">вернуться в обзор</RouterLink>.
    </p>
  </div>
</template>

<style scoped>
.order-status-enter-active,
.order-status-leave-active {
  transition: opacity 150ms ease, transform 150ms ease;
}
.order-status-enter-from {
  opacity: 0;
  transform: translateY(3px);
}
.order-status-leave-to {
  opacity: 0;
  transform: translateY(-3px);
}
.order-row {
  transition: opacity 170ms ease, transform 170ms ease;
}
.order-row--leaving {
  opacity: 0;
  transform: translateY(4px);
}
.order-row--entering {
  animation: order-row-in 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.order-content-enter-active,
.order-content-leave-active {
  transition: opacity 170ms ease, transform 170ms ease;
}
.order-content-enter-from {
  opacity: 0;
  transform: translateY(5px);
}
.order-content-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
@keyframes order-row-in {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .order-status-enter-active,
  .order-status-leave-active {
    transition-duration: 1ms;
  }
  .order-status-enter-from,
  .order-status-leave-to,
  .order-row--leaving,
  .order-row--entering,
  .order-content-enter-active,
  .order-content-leave-active {
    transform: none;
    animation: none;
  }
}
</style>
