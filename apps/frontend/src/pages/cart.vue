<script setup lang="ts">
defineOptions({ name: 'CartView' })

import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { storeToRefs } from 'pinia'

import CartLineItem from '@/components/CartLineItem.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import { catalogReturnPath } from '@/lib/catalog-path'
import { formatMoney, formatQuantity } from '@/lib/money'
import AnimatedNumber from '@/components/ui/AnimatedNumber.vue'
import { useCartStore } from '@/stores/cart'
import type { CartItemDto } from '@/types/api'

const cart = useCartStore()
const catalogPath = catalogReturnPath()
const { items, count, totalAmount, state, error, isEmpty, pendingItemIds, isClearing, isBusy } = storeToRefs(cart)
const confirmClear = ref(false)

async function changeQuantity(item: CartItemDto, delta: number): Promise<void> {
  const next = item.quantity + delta
  if (next < 1 || next > Math.max(1, Math.min(item.stock, 99))) return
  await cart.updateQuantity(item.id, next)
}

async function removeItem(item: CartItemDto): Promise<void> {
  await cart.remove(item.id)
}

function isPending(item: CartItemDto): boolean {
  return pendingItemIds.value.includes(item.id)
}

async function clearCart(): Promise<void> {
  await cart.clear()
  confirmClear.value = false
}

onMounted(() => {
  if (state.value !== 'loading') void cart.load()
})
</script>

<template>
  <div class="shell py-10 sm:py-16">
    <header class="flex flex-wrap items-end justify-between gap-6 border-b border-ink/15 pb-6">
      <div>
        <h1 class="display mt-3 text-[clamp(2.25rem,7vw,7rem)]">Корзина.</h1>
      </div>
      <p class="font-mono text-[11px] uppercase tracking-[0.16em] text-steel sm:text-[10px]">Товаров: <AnimatedNumber :value="count" :format="formatQuantity" /> · <AnimatedNumber :value="totalAmount" :format="formatMoney" /></p>
    </header>

    <div v-if="state === 'loading'" class="mt-8 space-y-4" aria-busy="true">
      <div v-for="index in 3" :key="index" class="h-32 animate-pulse bg-paper-deep" />
    </div>

    <UiAlert v-else-if="state === 'error' && error" class="mt-8" title="Корзина не загрузилась" :message="error.message" :code="error.code" :request-id="error.requestId">
      <button type="button" class="btn-secondary" @click="cart.load()">Повторить</button>
    </UiAlert>

    <UiEmpty v-else-if="isEmpty" class="mt-8" title="Здесь пока пусто" description="Откройте каталог, чтобы выбрать сборку или компонент.">
      <RouterLink :to="catalogPath" class="btn-primary">Перейти в каталог ↗</RouterLink>
    </UiEmpty>

    <div v-else-if="items.length" class="mt-8 grid gap-10 lg:grid-cols-12 lg:gap-14">
      <section class="lg:col-span-8">
        <ul class="border-t border-line">
          <CartLineItem v-for="item in items" :key="item.id" :item="item" :pending="isPending(item)" :clearing="isClearing" @change="changeQuantity" @remove="removeItem" />
        </ul>
        <div class="mt-6 flex flex-wrap items-center justify-between gap-4">
          <RouterLink :to="catalogPath" class="btn-ghost">← Продолжить выбор</RouterLink>
          <template v-if="!confirmClear">
            <button type="button" class="inline-flex min-h-11 items-center text-[10px] uppercase tracking-[0.12em] text-steel underline underline-offset-4 hover:text-error" :disabled="isBusy" @click="confirmClear = true">Очистить корзину</button>
          </template>
          <div v-else class="flex flex-wrap items-center gap-3 text-xs"><span class="text-steel">Удалить все позиции?</span><button type="button" class="inline-flex min-h-11 items-center text-error underline" :disabled="isBusy" @click="clearCart">Да</button><button type="button" class="inline-flex min-h-11 items-center text-steel underline" @click="confirmClear = false">Нет</button></div>
        </div>
      </section>

      <aside class="lg:col-span-4">
        <div class="glass sticky top-24 p-6">
          <p class="eyebrow">Итог</p>
          <dl class="mt-5 border-t border-ink/15">
            <div class="flex justify-between border-b border-ink/15 py-3 text-sm"><dt class="text-steel">Товары</dt><dd><AnimatedNumber :value="totalAmount" :format="formatMoney" /></dd></div>
            <div class="flex justify-between border-b border-ink/15 py-3 text-sm"><dt class="text-steel">Доставка</dt><dd class="text-steel">рассчитывается отдельно</dd></div>
          </dl>
          <div class="mt-5 flex items-end justify-between"><span class="text-[10px] uppercase tracking-[0.14em] text-steel">Итого</span><span class="font-mono text-2xl"><AnimatedNumber :value="totalAmount" :format="formatMoney" /></span></div>
          <RouterLink to="/checkout" class="btn-primary mt-6 w-full">Оформить заказ ↗</RouterLink>
          <p class="mt-3 text-center text-[10px] leading-5 text-steel">Проверка состава и подтверждение — на следующем шаге.</p>
        </div>
      </aside>
    </div>
  </div>
</template>
