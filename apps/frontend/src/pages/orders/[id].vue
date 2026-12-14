<script setup lang="ts">
defineOptions({ name: 'OrderDetailView' })

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import OrderStatusBadge from '@/components/OrderStatusBadge.vue'
import UiAlert from '@/components/UiAlert.vue'
import { toApiClientError } from '@/lib/api-client'
import { formatDateTime } from '@/lib/date'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { catalogReturnPath } from '@/lib/catalog-path'
import { formatMoney } from '@/lib/money'
import { canCancel } from '@/lib/order-status'
import { cancelOrder, fetchOrder } from '@/services/orders.service'
import type { OrderDto } from '@/types/api'
import type { RequestState } from '@/types/request'

const route = useRoute()
const catalogPath = catalogReturnPath()
const order = ref<OrderDto | null>(null)
const state = ref<RequestState>('idle')
const error = ref<UiError | null>(null)
const confirmCancel = ref(false)
const cancelling = ref(false)
const cancelError = ref<UiError | null>(null)
let controller: AbortController | null = null

const orderId = computed(() => { const raw = route.params.id; return Array.isArray(raw) ? (raw[0] ?? '') : raw })
const cancellable = computed(() => (order.value ? canCancel(order.value.status) : false))

async function load(): Promise<void> {
  controller?.abort(); controller = new AbortController(); state.value = 'loading'; error.value = null; confirmCancel.value = false; cancelError.value = null
  try { order.value = await fetchOrder(orderId.value, controller.signal); state.value = 'success' }
  catch (caught) { if (toApiClientError(caught).isCanceled) return; order.value = null; error.value = describeError(caught); state.value = 'error' }
}

async function cancel(): Promise<void> {
  if (!order.value || cancelling.value) return
  cancelling.value = true; cancelError.value = null
  try { order.value = await cancelOrder(order.value.id); confirmCancel.value = false }
  catch (caught) { if (!toApiClientError(caught).isCanceled) cancelError.value = describeError(caught) }
  finally { cancelling.value = false }
}

watch(() => route.params.id, () => { void load() }, { immediate: true })
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="shell py-10 sm:py-16">
    <RouterLink to="/orders" class="btn-ghost mb-8">← Все заказы</RouterLink>
    <div v-if="state === 'loading'" class="space-y-4" aria-busy="true"><div class="h-16 w-2/3 animate-pulse bg-paper-deep" /><div class="h-64 animate-pulse bg-paper-deep" /></div>
    <UiAlert v-else-if="state === 'error' && error" title="Заказ не загрузился" :message="error.message" :code="error.code" :request-id="error.requestId"><button type="button" class="btn-secondary" @click="load">Повторить</button></UiAlert>
    <template v-else-if="order">
      <header class="grid gap-6 border-b border-ink/15 pb-8 lg:grid-cols-12">
        <div class="lg:col-span-8">
          <h1 class="display mt-3 text-[clamp(3rem,7vw,7rem)]">Заказ.</h1>
          <p class="select-text mt-4 break-all font-mono text-xs text-steel">№ {{ order.id }}</p>
          <p class="mt-1 text-sm text-steel">Оформлен {{ formatDateTime(order.createdAt) }}</p>
        </div>
        <div class="flex flex-col items-start justify-end gap-3 lg:col-span-4 lg:items-end">
          <OrderStatusBadge :status="order.status" />
          <p class="font-mono text-2xl tracking-[-0.04em]">{{ formatMoney(order.totalAmount) }}</p>
        </div>
      </header>

      <UiAlert v-if="cancelError" class="mt-6" title="Не удалось отменить заказ" :message="cancelError.message" :code="cancelError.code" :request-id="cancelError.requestId" />

      <div class="mt-8 grid gap-10 lg:grid-cols-12 lg:gap-14">
        <section class="lg:col-span-8">
          <div class="flex items-center justify-between border-b border-line py-3"><p class="font-mono text-[10px] uppercase tracking-[0.16em] text-copper">Состав</p><p class="font-mono text-[9px] uppercase tracking-[0.14em] text-steel">PC STORE</p></div>
          <ul>
            <li v-for="item in order.items" :key="item.id" class="grid gap-3 border-b border-line py-5 sm:grid-cols-[1fr_auto]">
              <div><p class="font-display text-lg uppercase tracking-[-0.03em]">{{ item.productNameSnapshot }}</p><p class="mt-1 text-xs text-steel">{{ formatMoney(item.price) }} × {{ item.quantity }}</p><RouterLink :to="`/products/${item.productId}`" class="mt-1 inline-flex min-h-11 items-center text-[10px] uppercase tracking-[0.12em] text-steel underline underline-offset-4 hover:text-copper">Открыть объект</RouterLink></div>
              <p class="font-mono text-sm sm:text-right">{{ formatMoney(item.lineTotal) }}</p>
            </li>
          </ul>

          <div v-if="cancellable" class="mt-8 border border-line p-5">
            <template v-if="!confirmCancel"><div class="flex flex-wrap items-center justify-between gap-4"><p class="text-sm text-steel">Заказ ещё можно отменить — остатки вернутся на склад.</p><button type="button" class="btn-secondary" :disabled="cancelling" @click="confirmCancel = true">Отменить заказ</button></div></template>
            <template v-else><p class="text-sm">Отменить заказ? Действие необратимо.</p><div class="mt-4 flex gap-3"><button type="button" class="btn-primary bg-error hover:bg-error/85" :disabled="cancelling" @click="cancel">{{ cancelling ? 'Отменяем…' : 'Да, отменить' }}</button><button type="button" class="btn-secondary" :disabled="cancelling" @click="confirmCancel = false">Нет</button></div></template>
          </div>
        </section>

        <aside class="lg:col-span-4">
          <div class="glass sticky top-24 p-6">
            <p class="eyebrow">Итого</p>
            <dl class="mt-5 border-t border-ink/15">
              <div class="flex justify-between border-b border-ink/15 py-3 text-sm"><dt class="text-steel">Позиции</dt><dd>{{ order.itemCount }}</dd></div>
              <div class="flex justify-between border-b border-ink/15 py-3 text-sm"><dt class="text-steel">Статус</dt><dd><OrderStatusBadge :status="order.status" /></dd></div>
              <div class="flex items-end justify-between py-4"><dt class="text-[10px] uppercase tracking-[0.14em] text-steel">Итого</dt><dd class="font-mono text-xl">{{ formatMoney(order.totalAmount) }}</dd></div>
            </dl>
            <RouterLink :to="catalogPath" class="btn-secondary mt-3 w-full">Продолжить выбор</RouterLink>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
