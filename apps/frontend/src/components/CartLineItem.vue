<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import ProductImage from '@/components/ProductImage.vue'
import AnimatedNumber from '@/components/ui/AnimatedNumber.vue'
import { formatMoney } from '@/lib/money'
import type { CartItemDto } from '@/types/api'

const props = defineProps<{ item: CartItemDto; pending: boolean; clearing: boolean }>()
const emit = defineEmits<{ change: [item: CartItemDto, delta: number]; remove: [item: CartItemDto] }>()

const maxQuantity = computed(() => Math.max(1, Math.min(props.item.stock, 99)))
const locked = computed(() => props.pending || props.clearing)

function change(delta: number): void {
  if (locked.value) return
  const next = props.item.quantity + delta
  if (next < 1 || next > maxQuantity.value) return
  emit('change', props.item, delta)
}

function remove(): void {
  if (locked.value) return
  emit('remove', props.item)
}
</script>

<template>
  <li class="relative grid gap-4 border-b border-line py-6 sm:grid-cols-[140px_1fr_auto] sm:gap-6" :aria-busy="pending || clearing">
    <RouterLink :to="`/products/${item.productId}`" class="aspect-square overflow-hidden rounded-xl bg-paper-deep">
      <ProductImage :src="item.imageUrl" :alt="item.name" />
    </RouterLink>
    <div class="flex min-w-0 flex-col justify-between gap-4">
      <div class="flex items-start justify-between gap-4">
        <div>
          <RouterLink :to="`/products/${item.productId}`" class="mt-1 block font-display text-xl uppercase tracking-[-0.04em] hover:text-copper">{{ item.name }}</RouterLink>
          <p class="mt-1 font-mono text-[9px] uppercase tracking-[0.12em]" :class="item.stock > 0 ? 'text-success' : 'text-error'">{{ item.stock > 0 ? `в наличии ${item.stock}` : 'нет в наличии' }}</p>
        </div>
        <button type="button" class="inline-flex min-h-11 items-center text-[10px] uppercase tracking-[0.12em] text-steel underline decoration-line underline-offset-4 hover:text-error disabled:opacity-40" :disabled="clearing" :aria-disabled="locked" @click="remove">Удалить</button>
      </div>
      <div class="flex items-end justify-between gap-4">
        <div class="inline-flex items-center border border-line">
          <button type="button" class="grid h-11 w-11 place-items-center text-base disabled:opacity-30" :disabled="clearing || item.quantity <= 1" :aria-disabled="locked" :aria-label="`Уменьшить количество: ${item.name}`" @click="change(-1)">−</button>
          <span class="relative grid h-11 w-11 place-items-center overflow-hidden border-x border-line font-mono text-xs">
            <Transition name="quantity" mode="out-in">
              <span :key="item.quantity" class="quantity-value">{{ item.quantity }}</span>
            </Transition>
          </span>
          <button type="button" class="grid h-11 w-11 place-items-center text-base disabled:opacity-30" :disabled="clearing || item.quantity >= maxQuantity" :aria-disabled="locked" :aria-label="`Увеличить количество: ${item.name}`" @click="change(1)">+</button>
        </div>
        <div class="text-right">
          <p class="font-mono text-base"><AnimatedNumber :value="item.lineTotal" :format="formatMoney" /></p>
          <p class="mt-1 text-[10px] text-steel">{{ formatMoney(item.price) }} / шт.</p>
        </div>
      </div>
    </div>
    <span v-if="pending" class="cart-line__pending" aria-hidden="true"><span /></span>
  </li>
</template>
