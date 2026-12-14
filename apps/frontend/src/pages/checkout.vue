<script setup lang="ts">
defineOptions({ name: 'CheckoutView' })

import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import ProductImage from '@/components/ProductImage.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import AnimatedNumber from '@/components/ui/AnimatedNumber.vue'
import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { catalogReturnPath } from '@/lib/catalog-path'
import { formatMoney, formatQuantity } from '@/lib/money'
import { createIdempotencyKey, createOrder } from '@/services/orders.service'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'

const cart = useCartStore()
const auth = useAuthStore()
const router = useRouter()
const catalogPath = catalogReturnPath()
const { items, count, totalAmount, state, error, isEmpty } = storeToRefs(cart)
const { user } = storeToRefs(auth)
const submitting = ref(false)
const submitError = ref<UiError | null>(null)
const idempotencyKey = ref<string | null>(null)

const canSubmit = computed(() => items.value.length > 0 && !submitting.value && !isEmpty.value)

async function submit(): Promise<void> {
  if (!canSubmit.value) return
  submitting.value = true
  submitError.value = null
  idempotencyKey.value ??= createIdempotencyKey()

  try {
    const order = await createOrder(idempotencyKey.value)
    cart.reset()
    await router.push(`/orders/${order.id}`)
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled) return
    submitError.value = describeError(caught)
  } finally {
    submitting.value = false
  }
}

function reloadCart(): void {
  if (state.value === 'loading') return
  void cart.load()
}

onMounted(() => {
  if (state.value !== 'loading') void cart.load()
})
</script>

<template>
  <div class="shell py-10 sm:py-16">
    <header class="border-b border-ink/15 pb-6">
      <h1 class="display mt-3 text-[clamp(1.6rem,6.5vw,6.5rem)]">Оформление.</h1>
    </header>

    <div v-if="state === 'loading'" class="mt-8 h-80 animate-pulse bg-paper-deep" aria-busy="true" />
    <UiAlert v-else-if="state === 'error' && error" class="mt-8" title="Не удалось загрузить заказ" :message="error.message" :code="error.code" :request-id="error.requestId">
      <button type="button" class="btn-secondary" @click="reloadCart">Повторить</button>
    </UiAlert>
    <UiEmpty v-else-if="isEmpty" class="mt-8" title="Корзина пуста" description="Добавьте объект перед оформлением заказа.">
      <RouterLink :to="catalogPath" class="btn-primary">В каталог ↗</RouterLink>
    </UiEmpty>

    <div v-else class="mt-8 grid gap-10 lg:grid-cols-12 lg:gap-16">
      <section class="min-w-0 lg:col-span-7">
        <div class="flex items-center justify-between border-b border-line py-4">
          <p class="font-mono text-[10px] uppercase tracking-[0.16em] text-copper">Состав</p>
          <RouterLink to="/cart" class="inline-flex min-h-11 items-center text-[10px] uppercase tracking-[0.12em] text-steel underline underline-offset-4 hover:text-ink">Изменить</RouterLink>
        </div>
        <ul class="border-b border-line">
          <li v-for="item in items" :key="item.id" class="flex items-center gap-3 border-b border-line py-4 last:border-b-0 sm:gap-4">
            <div class="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-paper-deep sm:h-20 sm:w-24"><ProductImage :src="item.imageUrl" :alt="item.name" /></div>
            <div class="min-w-0 flex-1"><p class="truncate font-display text-sm uppercase tracking-[-0.03em] sm:text-base">{{ item.name }}</p><p class="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-steel">{{ item.quantity }} × {{ formatMoney(item.price) }}</p></div>
            <p class="shrink-0 text-right font-mono text-xs sm:text-sm">{{ formatMoney(item.lineTotal) }}</p>
          </li>
        </ul>

        <div class="mt-10 border-b border-line py-4">
          <p class="font-mono text-[10px] uppercase tracking-[0.16em] text-copper">Получатель</p>
        </div>
        <dl class="grid gap-4 py-5 sm:grid-cols-2">
          <div><dt class="eyebrow">Аккаунт</dt><dd class="select-text mt-2 break-all text-sm">{{ user?.email }}</dd></div>
          <div><dt class="eyebrow">Идентификатор</dt><dd class="select-text mt-2 break-all font-mono text-xs text-steel">{{ user?.id }}</dd></div>
        </dl>
        <p class="border-l border-copper pl-4 text-xs leading-5 text-steel">Доставка и оплата согласуются после подтверждения заказа. Сейчас фиксируется состав и стоимость.</p>

        <div class="mt-10 border-b border-line py-4">
          <p class="font-mono text-[10px] uppercase tracking-[0.16em] text-copper">Подтверждение</p>
        </div>
        <UiAlert v-if="submitError" class="mt-5" title="Заказ не создан" :message="submitError.message" :code="submitError.code" :request-id="submitError.requestId" />
        <button type="button" class="btn-primary mt-6 w-full sm:w-auto" :disabled="!canSubmit" @click="submit">{{ submitting ? 'Создаём заказ…' : 'Подтвердить заказ ↗' }}</button>
        <p class="mt-3 text-[10px] text-steel">Нажимая кнопку, вы подтверждаете состав заказа.</p>
      </section>

      <aside class="min-w-0 lg:col-span-5">
        <div class="glass sticky top-24 p-6">
          <p class="eyebrow">Итого</p>
          <div class="mt-5 flex items-end justify-between border-b border-ink/15 pb-4"><span class="text-sm text-steel">Позиции</span><span class="font-mono text-sm"><AnimatedNumber :value="count" :format="formatQuantity" /></span></div>
          <div class="mt-4 flex items-end justify-between"><span class="text-[10px] uppercase tracking-[0.14em] text-steel">Итого</span><span class="font-mono text-3xl"><AnimatedNumber :value="totalAmount" :format="formatMoney" /></span></div>
          <ul class="mt-6 flex flex-col gap-2 border-t border-ink/15 pt-4 text-[11px] uppercase tracking-[0.1em] text-steel sm:text-[10px]">
            <li class="flex justify-between"><span>Оплата</span><span class="text-ink">при подтверждении</span></li>
            <li class="flex justify-between"><span>Доставка</span><span class="text-ink">отдельно</span></li>
            <li class="flex justify-between"><span>Сборка</span><span class="text-ink">PC STORE</span></li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</template>
