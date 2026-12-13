<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import ProductImage from '@/components/ProductImage.vue'
import { CATEGORY_IMAGES, CATEGORY_LABELS, keySpecs } from '@/lib/catalog'
import { formatMoney } from '@/lib/money'
import { loginRedirect } from '@/router/guards'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'
import type { ProductDto } from '@/types/api'

const props = defineProps<{ product: ProductDto; eager?: boolean; priority?: boolean }>()
const auth = useAuthStore()
const cart = useCartStore()
const router = useRouter()
const adding = ref(false)
const added = ref(false)
const failed = ref(false)

const inStock = computed(() => props.product.stock > 0)
const specs = computed(() => keySpecs(props.product.specs, ['cpu', 'gpu', 'memory', 'capacity', 'socket']).slice(0, 2))
const image = computed(() => props.product.imageUrl || CATEGORY_IMAGES[props.product.category])

async function add(): Promise<void> {
  if (!inStock.value || adding.value) return
  if (!auth.isAuthenticated) {
    await router.push(loginRedirect(`/products/${props.product.id}`))
    return
  }
  adding.value = true
  failed.value = false
  const ok = await cart.add(props.product.id, 1)
  adding.value = false
  added.value = ok
  if (ok) window.setTimeout(() => { added.value = false }, 1800)
  else failed.value = true
}
</script>

<template>
  <article class="group flex h-full min-w-0 flex-col">
    <RouterLink :to="`/products/${product.id}`" class="relative block aspect-[4/3] overflow-hidden rounded-xl bg-paper-deep" :aria-label="`Открыть ${product.name}`">
      <ProductImage :src="image" :alt="product.name" :eager="eager" :priority="priority" sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" />
      <span v-if="product.isFeatured" class="absolute left-3 top-3 bg-ink px-2 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-paper">Выбор PC STORE</span>
      <span class="absolute bottom-3 right-3 font-mono text-[9px] uppercase tracking-[0.14em] text-paper/90 mix-blend-difference">
        {{ product.brand ?? product.category }}
      </span>
    </RouterLink>

    <div class="flex flex-1 flex-col pt-4">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <p class="font-mono text-[9px] uppercase tracking-[0.18em] text-steel">{{ CATEGORY_LABELS[product.category] }}</p>
          <h3 class="mt-1 truncate font-display text-[17px] font-medium uppercase tracking-[-0.04em]">
            <RouterLink :to="`/products/${product.id}`" class="transition-colors hover:text-copper">{{ product.name }}</RouterLink>
          </h3>
        </div>
        <p class="shrink-0 font-mono text-[11px] tracking-[-0.02em]">{{ formatMoney(product.price) }}</p>
      </div>

      <p v-if="product.tagline" class="mt-2 line-clamp-2 text-[13px] leading-5 text-steel">{{ product.tagline }}</p>
      <ul v-if="specs.length" class="mt-3 flex flex-col gap-1 border-t border-line pt-3">
        <li v-for="spec in specs" :key="spec" class="font-mono text-[9px] uppercase tracking-[0.06em] text-steel">{{ spec }}</li>
      </ul>

      <div class="mt-auto flex items-center justify-between gap-3 pt-4">
        <span class="inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em]" :class="inStock ? 'text-success' : 'text-steel'">
          <span class="h-1.5 w-1.5 rounded-full" :class="inStock ? 'bg-success' : 'bg-steel/50'" />
          {{ inStock ? `в наличии ${product.stock}` : 'под заказ' }}
        </span>
        <button type="button" class="inline-flex items-center gap-2 border-b pb-1 text-[10px] uppercase tracking-[0.14em] transition-colors disabled:opacity-45" :class="added ? 'border-success text-success' : 'border-ink/30 hover:border-copper hover:text-copper'" :disabled="!inStock || adding" @click="add">
          {{ adding ? '…' : added ? 'Добавлено' : inStock ? 'В корзину' : 'Нет' }}
        </button>
      </div>
      <p class="mt-2 min-h-4 text-[11px] text-error" aria-live="polite">{{ failed ? (cart.error?.message ?? 'Не удалось добавить') : '\u00A0' }}</p>
    </div>
  </article>
</template>
