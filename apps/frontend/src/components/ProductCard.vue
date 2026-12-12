<script setup lang="ts">
import { computed } from 'vue'

import type { Product } from '@/api/products'

const props = defineProps<{
  product: Product
}>()

const priceFormatter = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 2,
})

const formattedPrice = computed(() => {
  const value = Number(props.product.price)
  return Number.isFinite(value) ? priceFormatter.format(value) : props.product.price
})

const inStock = computed(() => props.product.stock > 0)
</script>

<template>
  <article
    class="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md focus-within:border-indigo-400"
  >
    <div class="aspect-4/3 overflow-hidden bg-slate-100">
      <img
        v-if="product.imageUrl"
        :src="product.imageUrl"
        :alt="product.name"
        class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        loading="lazy"
      />
      <div v-else class="flex h-full w-full items-center justify-center text-sm text-slate-400">
        Нет изображения
      </div>
    </div>

    <div class="flex flex-1 flex-col gap-2 p-4">
      <h3 class="text-base font-semibold text-slate-900">{{ product.name }}</h3>
      <p v-if="product.description" class="line-clamp-2 text-sm text-slate-600">
        {{ product.description }}
      </p>
      <p v-else class="text-sm text-slate-400">Описание не указано</p>

      <div class="mt-auto flex items-center justify-between gap-2 pt-2">
        <span class="text-lg font-semibold text-slate-900">{{ formattedPrice }}</span>
        <span
          class="rounded-full px-2 py-0.5 text-xs font-medium"
          :class="inStock ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'"
        >
          {{ inStock ? `В наличии: ${product.stock}` : 'Нет в наличии' }}
        </span>
      </div>
    </div>
  </article>
</template>
