<script setup lang="ts">
defineOptions({ name: 'OrdersView' })

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import OrderStatusBadge from '@/components/OrderStatusBadge.vue'
import AnimatedNumber from '@/components/ui/AnimatedNumber.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import UiPagination from '@/components/UiPagination.vue'
import { toApiClientError } from '@/lib/api-client'
import { formatDateTime } from '@/lib/date'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { catalogReturnPath } from '@/lib/catalog-path'
import { formatMoney, formatQuantity } from '@/lib/money'
import { clampPageNumber } from '@/lib/pagination'
import { fetchOrders } from '@/services/orders.service'
import type { OrderDto } from '@/types/api'
import type { RequestState } from '@/types/request'

const PAGE_SIZE = 10
const route = useRoute()
const router = useRouter()
const catalogPath = catalogReturnPath()
const orders = ref<OrderDto[]>([])
const total = ref(0)
const state = ref<RequestState>('idle')
const error = ref<UiError | null>(null)
const page = ref(1)
let controller: AbortController | null = null
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const isLoading = computed(() => state.value === 'loading')

function readPage(value: unknown): number { const raw = typeof value === 'string' ? Number(value) : Number.NaN; return Number.isInteger(raw) && raw > 0 ? raw : 1 }
function buildOrdersQuery(pageNumber: number): Record<string, string> {
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(route.query)) {
    if (key !== 'page' && typeof value === 'string' && value.length > 0) query[key] = value
  }
  if (pageNumber > 1) query.page = String(pageNumber)
  return query
}
async function load(): Promise<void> {
  controller?.abort()
  const request = new AbortController()
  controller = request
  state.value = 'loading'; error.value = null
  try {
    const result = await fetchOrders({ limit: PAGE_SIZE, offset: (page.value - 1) * PAGE_SIZE }, request.signal)
    if (request.signal.aborted) return
    const lastPage = clampPageNumber(page.value, result.total, PAGE_SIZE)
    if (lastPage !== page.value) {
      page.value = lastPage
      await router.replace({ path: '/orders', query: buildOrdersQuery(lastPage) })
      return
    }
    orders.value = result.items; total.value = result.total; state.value = 'success'
  } catch (caught) {
    if (request.signal.aborted || toApiClientError(caught).isCanceled) return
    orders.value = []; total.value = 0; error.value = describeError(caught); state.value = 'error'
  }
}
async function changePage(next: number): Promise<void> { page.value = next; await router.replace({ path: '/orders', query: buildOrdersQuery(next) }) }
watch(() => route.query.page, (value) => { page.value = readPage(value); void load() }, { immediate: true })
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="shell py-10 sm:py-16">
    <header class="flex flex-wrap items-end justify-between gap-5 border-b border-ink/15 pb-6"><div><h1 class="display mt-3 text-[clamp(2.8rem,7vw,7rem)]">Мои заказы.</h1></div><p v-if="state === 'success'" class="font-mono text-[10px] uppercase tracking-[0.16em] text-steel"><AnimatedNumber :value="total" :format="formatQuantity" /> заказов</p></header>
    <div v-if="state === 'loading'" class="mt-8 space-y-3" aria-busy="true"><div v-for="index in 3" :key="index" class="h-24 animate-pulse bg-paper-deep" /></div>
    <UiAlert v-else-if="state === 'error' && error" class="mt-8" title="История не загрузилась" :message="error.message" :code="error.code" :request-id="error.requestId"><button type="button" class="btn-secondary" @click="load">Повторить</button></UiAlert>
    <UiEmpty v-else-if="state === 'success' && orders.length === 0" class="mt-8" title="Заказов пока нет" description="Выберите сборку или компонент — история появится здесь."><RouterLink :to="catalogPath" class="btn-primary">В каталог ↗</RouterLink></UiEmpty>
    <template v-else-if="orders.length">
      <ul class="mt-8 border-t border-line">
        <li v-for="order in orders" :key="order.id" class="grid gap-4 border-b border-line py-5 sm:grid-cols-12 sm:items-center">
          <div class="sm:col-span-4"><RouterLink :to="`/orders/${order.id}`" class="select-text mt-1 inline-flex min-h-11 max-w-full items-center truncate font-mono text-xs hover:text-copper">{{ order.id }}</RouterLink></div>
          <div class="sm:col-span-3"><p class="font-mono text-[9px] uppercase tracking-[0.14em] text-steel">Оформлен</p><p class="mt-1 text-sm">{{ formatDateTime(order.createdAt) }}</p></div>
          <div class="sm:col-span-2"><OrderStatusBadge :status="order.status" /></div>
          <div class="sm:col-span-2 sm:text-right"><p class="font-mono text-[9px] uppercase tracking-[0.14em] text-steel">{{ order.itemCount }} поз.</p><p class="mt-1 font-mono text-sm">{{ formatMoney(order.totalAmount) }}</p></div>
          <RouterLink :to="`/orders/${order.id}`" class="btn-ghost sm:col-span-1 sm:justify-end">Открыть ↗</RouterLink>
        </li>
      </ul>
      <div class="mt-8"><UiPagination :page="page" :total-pages="totalPages" :disabled="isLoading" @change="changePage" /></div>
    </template>
  </div>
</template>
