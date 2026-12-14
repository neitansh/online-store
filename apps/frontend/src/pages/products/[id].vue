<script setup lang="ts">
defineOptions({ name: 'ProductDetailView' })

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import ProductCard from '@/components/ProductCard.vue'
import ProductImage from '@/components/ProductImage.vue'
import UiAlert from '@/components/UiAlert.vue'
import { CATEGORY_LABELS, CATEGORY_IMAGES, specLabel } from '@/lib/catalog'
import { catalogReturnPath } from '@/lib/catalog-path'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { formatMoney } from '@/lib/money'
import { loginRedirect, safeRedirect } from '@/router/guards'
import { fetchProduct, fetchProducts } from '@/services/products.service'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'
import type { ProductDto } from '@/types/api'
import type { RequestState } from '@/types/request'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const cart = useCartStore()
const catalogPath = catalogReturnPath()

const product = ref<ProductDto | null>(null)
const related = ref<ProductDto[]>([])
const state = ref<RequestState>('idle')
const error = ref<UiError | null>(null)
const quantity = ref(1)
const adding = ref(false)
const added = ref(false)
const cartError = ref<UiError | null>(null)
let controller: AbortController | null = null
let relatedController: AbortController | null = null

const productId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? (raw[0] ?? '') : raw
})
const image = computed(() => product.value?.imageUrl || (product.value ? CATEGORY_IMAGES[product.value.category] : null))
const inStock = computed(() => (product.value?.stock ?? 0) > 0)
const maxQuantity = computed(() => Math.max(1, Math.min(product.value?.stock ?? 0, 99)))
const canAdd = computed(() => inStock.value && !adding.value && quantity.value >= 1 && quantity.value <= maxQuantity.value)
const specs = computed(() => Object.entries(product.value?.specs ?? {}))
const isBuild = computed(() => product.value?.category === 'PREBUILT')
const heroSpecs = computed(() => specs.value.slice(0, isBuild.value ? 3 : 5))

async function load(): Promise<void> {
  controller?.abort()
  relatedController?.abort()
  controller = new AbortController()
  relatedController = new AbortController()
  state.value = 'loading'
  error.value = null
  added.value = false
  cartError.value = null
  related.value = []

  let loaded: ProductDto
  try {
    loaded = await fetchProduct(productId.value, controller.signal)
    product.value = loaded
    quantity.value = 1
    state.value = 'success'
  } catch (caught) {
    const apiError = caught as { isCanceled?: boolean }
    if (apiError.isCanceled) return
    product.value = null
    error.value = describeError(caught)
    state.value = 'error'
    return
  }

  try {
    const list = await fetchProducts({ limit: 4, offset: 0, category: loaded.category }, relatedController.signal)
    related.value = list.items.filter((item) => item.id !== loaded.id).slice(0, 3)
  } catch (caught) {
    const apiError = caught as { isCanceled?: boolean }
    if (!apiError.isCanceled) related.value = []
  }
}

function decrease(): void { quantity.value = Math.max(1, quantity.value - 1) }
function increase(): void { quantity.value = Math.min(maxQuantity.value, quantity.value + 1) }

async function addToCart(): Promise<void> {
  if (!product.value || !canAdd.value) return
  if (!auth.isAuthenticated) {
    await router.push(loginRedirect(safeRedirect(route.fullPath) ?? '/'))
    return
  }
  adding.value = true
  added.value = false
  cartError.value = null
  const ok = await cart.add(product.value.id, quantity.value)
  adding.value = false
  added.value = ok
  if (!ok) cartError.value = cart.error
}

watch(() => route.params.id, () => { void load() }, { immediate: true })
onBeforeUnmount(() => { controller?.abort(); relatedController?.abort() })
</script>

<template>
  <div>
    <div v-if="state === 'loading'" class="shell py-12" aria-busy="true">
      <div class="grid gap-8 lg:grid-cols-12"><div class="aspect-[5/4] animate-pulse bg-paper-deep lg:col-span-7" /><div class="space-y-4 lg:col-span-5"><div class="h-4 w-1/3 animate-pulse bg-paper-deep" /><div class="h-20 animate-pulse bg-paper-deep" /><div class="h-40 animate-pulse bg-paper-deep" /></div></div>
    </div>

    <div v-else-if="state === 'error' && error" class="shell py-20">
      <UiAlert title="Объект не загрузился" :message="error.message" :code="error.code" :request-id="error.requestId">
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-secondary" @click="load">Повторить</button>
          <RouterLink :to="catalogPath" class="btn-secondary">Вернуться в каталог</RouterLink>
        </div>
      </UiAlert>
    </div>

    <template v-else-if="product">
      <div class="shell py-6">
        <nav class="flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-steel" aria-label="Хлебные крошки">
          <RouterLink to="/" class="hover:text-ink">PC STORE</RouterLink><span>/</span>
          <RouterLink :to="catalogPath" class="hover:text-ink">Каталог</RouterLink><span>/</span>
          <RouterLink :to="`/products?category=${product.category}`" class="hover:text-ink">{{ CATEGORY_LABELS[product.category] }}</RouterLink><span>/</span>
          <span class="text-ink">{{ product.name }}</span>
        </nav>
      </div>

      <article class="shell grid gap-8 pb-16 lg:grid-cols-12 lg:gap-12">
        <div class="min-w-0 lg:col-span-7">
          <div class="relative aspect-[5/4] overflow-hidden rounded-2xl bg-ink">
            <ProductImage :src="image" :alt="product.name" eager priority sizes="(max-width: 1023px) 100vw, 58vw" />
            <div class="absolute left-4 top-4 flex items-center gap-2 bg-paper/85 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] backdrop-blur">
              {{ CATEGORY_LABELS[product.category] }}
            </div>
          </div>

          <div class="mt-8 border-t border-line pt-6">
            <p class="eyebrow">Описание</p>
            <p class="mt-4 max-w-3xl whitespace-pre-line break-words text-[15px] leading-7 text-steel">{{ product.description ?? 'Описание готовится.' }}</p>
          </div>

          <section class="mt-12">
            <div class="flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-end sm:justify-between">
              <h2 class="font-display text-xl uppercase tracking-[-0.04em] sm:text-2xl">{{ isBuild ? 'Конфигурация' : 'Характеристики' }}</h2>
              <span class="font-mono text-[10px] uppercase tracking-[0.16em] text-steel">{{ specs.length }} характеристик</span>
            </div>
            <dl class="grid sm:grid-cols-2 sm:gap-x-10">
              <div v-for="[key, value] in specs" :key="key" class="spec-line min-w-0 sm:col-span-1">
                <dt class="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-steel">{{ specLabel(key) }}</dt>
                <dd class="min-w-0 break-words text-right text-sm">{{ value }}</dd>
              </div>
            </dl>
          </section>
        </div>

        <div class="min-w-0 lg:col-span-5">
          <div class="lg:sticky lg:top-24">
            <p class="eyebrow">{{ product.brand }}</p>
            <h1 class="display mt-3 text-[clamp(2rem,5.4vw,5.5rem)]">{{ product.name }}</h1>
            <p v-if="product.tagline" class="mt-4 text-base leading-6 text-steel">{{ product.tagline }}</p>

            <div class="mt-7 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-y border-line py-4">
              <span class="font-mono text-2xl tracking-[-0.05em]">{{ formatMoney(product.price) }}</span>
              <span class="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]" :class="inStock ? 'text-success' : 'text-steel'"><span class="h-1.5 w-1.5 rounded-full" :class="inStock ? 'bg-success' : 'bg-steel/50'" />{{ inStock ? `${product.stock} в наличии` : 'под заказ' }}</span>
            </div>

            <ul class="mt-5 flex flex-col gap-2 border-b border-line pb-5">
              <li v-for="[key, value] in heroSpecs" :key="key" class="flex justify-between gap-4 text-xs"><span class="shrink-0 font-mono uppercase tracking-[0.08em] text-steel">{{ specLabel(key) }}</span><span class="min-w-0 break-words text-right">{{ value }}</span></li>
            </ul>

            <UiAlert v-if="cartError" class="mt-5" title="Не удалось добавить" :message="cartError.message" :code="cartError.code" :request-id="cartError.requestId" />

            <div v-if="inStock" class="mt-5">
              <div class="flex items-center gap-3">
                <div class="inline-flex items-center border border-line">
                  <button type="button" class="grid h-11 w-11 place-items-center text-lg disabled:opacity-30" :disabled="quantity <= 1 || adding" aria-label="Уменьшить количество" @click="decrease">−</button>
                  <span class="relative grid h-11 w-10 place-items-center overflow-hidden border-x border-line font-mono text-xs"><Transition name="quantity" mode="out-in"><span :key="quantity" class="quantity-value">{{ quantity }}</span></Transition></span>
                  <button type="button" class="grid h-11 w-11 place-items-center text-lg disabled:opacity-30" :disabled="quantity >= maxQuantity || adding" aria-label="Увеличить количество" @click="increase">+</button>
                </div>
                <button type="button" class="btn-primary flex-1" :disabled="!canAdd" @click="addToCart">{{ adding ? 'Добавляем…' : added ? 'Добавлено ↗' : 'В корзину' }}</button>
              </div>
              <p v-if="added" class="mt-3 text-xs text-success" role="status">Товар добавлен. <RouterLink to="/cart" class="underline">Открыть корзину</RouterLink></p>
            </div>
            <button v-else type="button" class="btn-secondary mt-5 w-full" disabled>Нет в наличии</button>

            <div class="mt-6 grid grid-cols-2 gap-3 border-t border-line pt-5 text-[10px] uppercase tracking-[0.12em] text-steel">
              <p>Сборка и проверка</p><p class="text-right text-ink">PC STORE</p>
              <p>Возврат</p><p class="text-right text-ink">по условиям магазина</p>
            </div>
          </div>
        </div>
      </article>

      <section v-if="related.length" class="border-t border-line">
        <div class="shell py-14 sm:py-20">
          <div class="flex items-end justify-between border-b border-line pb-4">
            <div><p class="eyebrow">Похожие товары</p><h2 class="display mt-3 text-[clamp(2rem,4.5vw,4.5rem)]">Рядом.</h2></div>
            <RouterLink :to="`/products?category=${product.category}`" class="btn-ghost">Вся категория →</RouterLink>
          </div>
          <div class="mt-8 grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            <ProductCard v-for="item in related" :key="item.id" :product="item" />
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
