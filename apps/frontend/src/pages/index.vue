<script setup lang="ts">
defineOptions({ name: 'HomeView' })

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import { toApiClientError } from '@/lib/api-client'
import { CATEGORY_IMAGES, keySpecs } from '@/lib/catalog'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { formatMoney } from '@/lib/money'
import { fetchCategories } from '@/services/categories.service'
import { fetchProducts } from '@/services/products.service'
import type { CategoryDto, ProductDto } from '@/types/api'
import type { RequestState } from '@/types/request'

const products = ref<ProductDto[]>([])
const categories = ref<CategoryDto[]>([])
const productsState = ref<RequestState>('idle')
const productsError = ref<UiError | null>(null)
const categoriesState = ref<RequestState>('idle')
const categoriesError = ref<UiError | null>(null)
let productsController: AbortController | null = null
let categoriesController: AbortController | null = null

const productsPending = computed(
  () => productsState.value === 'idle' || productsState.value === 'loading',
)
const categoriesPending = computed(
  () => categoriesState.value === 'idle' || categoriesState.value === 'loading',
)

const builds = computed(() =>
  products.value
    .filter((product) => product.category === 'PREBUILT')
    .sort((left, right) => Number(right.isFeatured) - Number(left.isFeatured)),
)
const flagship = computed(() => builds.value[0] ?? null)
const components = computed(() => products.value.filter((product) => product.category !== 'PREBUILT'))
const featuredComponents = computed(() => components.value.slice(0, 4))
const visibleCategories = computed(() => categories.value.filter((category) => category.count > 0).slice(0, 7))
const systemSpecs = computed(() => keySpecs(flagship.value?.specs ?? null, ['cpu', 'gpu', 'ram']))

function webpSrc(src: string | null | undefined): string | null {
  return src && /^\/products\/.+\.webp$/i.test(src) ? src : null
}

async function loadProducts(): Promise<void> {
  productsController?.abort()
  const request = new AbortController()
  productsController = request
  productsState.value = 'loading'
  productsError.value = null

  try {
    const result = await fetchProducts(
      { limit: 100, offset: 0, sort: 'newest' },
      request.signal,
    )
    if (request.signal.aborted) return
    products.value = result.items
    productsState.value = 'success'
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled || request.signal.aborted) return
    products.value = []
    productsError.value = describeError(caught)
    productsState.value = 'error'
  }
}

async function loadCategories(): Promise<void> {
  categoriesController?.abort()
  const request = new AbortController()
  categoriesController = request
  categoriesState.value = 'loading'
  categoriesError.value = null

  try {
    const result = await fetchCategories(request.signal)
    if (request.signal.aborted) return
    categories.value = result.items
    categoriesState.value = 'success'
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled || request.signal.aborted) return
    categories.value = []
    categoriesError.value = describeError(caught)
    categoriesState.value = 'error'
  }
}

onMounted(() => {
  void loadProducts()
  void loadCategories()
})
onBeforeUnmount(() => {
  productsController?.abort()
  categoriesController?.abort()
})
</script>

<template>
  <div class="overflow-hidden">
    <section class="relative">
      <div class="shell pt-7 sm:pt-10">
        <div class="relative grid min-h-[620px] items-center gap-6 py-8 sm:min-h-[680px] lg:grid-cols-12 lg:py-12">
          <div class="relative z-20 flex flex-col items-start lg:col-span-8">
            <h1 class="display text-[clamp(1.75rem,9.8vw,8.8rem)] lg:text-[clamp(3.2rem,8.2vw,8.8rem)]">
              Готовые<br />сборки<br /><span class="text-copper">как инструмент.</span>
            </h1>
            <p class="mt-7 max-w-md text-[15px] leading-7 text-steel sm:text-base">
              Готовые сборки и отобранные компоненты для работы, творчества и исследований.
            </p>
            <div class="mt-8 flex flex-wrap items-center gap-3">
              <RouterLink to="/products?category=PREBUILT" class="btn-primary">
                Смотреть сборки <span aria-hidden="true">↗</span>
              </RouterLink>
            </div>
          </div>

          <div class="relative h-[360px] bg-paper sm:h-[500px] lg:absolute lg:inset-y-0 lg:right-0 lg:h-full lg:w-[44%] lg:min-h-[640px]">
            <div class="pointer-events-none absolute -inset-y-px inset-x-0 bg-paper" aria-hidden="true" />
            <div class="hero-corner-mask pointer-events-none absolute bottom-0 left-0 z-[5] h-28 w-28" aria-hidden="true" />
            <div class="hero-visual relative h-full overflow-hidden rounded-2xl bg-paper">
              <picture class="block h-full w-full">
                <source media="(max-width: 640px)" srcset="/products/hero-system-700.webp" type="image/webp" />
                <source srcset="/products/hero-system.webp" type="image/webp" />
                <img
                  src="/products/hero-system.webp"
                  alt="Сборка PC STORE в графитовом корпусе"
                  width="1400"
                  height="1050"
                  class="h-full w-full object-cover object-center opacity-95"
                  fetchpriority="high"
                  decoding="async"
                />
              </picture>
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/55 via-ink/10 to-transparent" />
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-paper via-paper/75 to-transparent lg:via-paper/40" />
            </div>
          </div>
        </div>

        <div class="flex justify-end py-5 text-[10px] uppercase tracking-[0.16em]">
          <p class="font-mono text-steel">PC STORE — 2026</p>
        </div>
      </div>
    </section>

    <section class="border-b border-line">
      <div class="shell grid gap-10 py-16 sm:py-24 lg:grid-cols-12">
        <div class="lg:col-span-9">
          <p class="display text-[clamp(1.8rem,4.7vw,5rem)]">
            Не просто компьютер.<br /><span class="text-steel">Инструмент, который не мешает.</span>
          </p>
          <div class="mt-10 grid gap-8 border-t border-line pt-6 sm:grid-cols-2 lg:ml-auto lg:w-2/3">
            <p class="body-copy">Мы собираем компьютеры для тех, кому важны тишина, ресурс и предсказуемость. Каждый компонент отобран под задачу, а не под маркетинговую строчку.</p>
            <p class="body-copy">Визуальный язык PC STORE — это точность: честные материалы, ясные характеристики и ничего, что отвлекает от работы.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="bg-ink text-paper">
      <div class="shell py-16 sm:py-24">
        <div class="flex flex-wrap items-end justify-between gap-6 border-b border-paper/15 pb-6">
          <div>
            <h2 class="display mt-4 text-[clamp(2.5rem,6.5vw,7rem)]">Готовые<br /><span class="text-copper-light">сборки.</span></h2>
          </div>
          <RouterLink to="/products?category=PREBUILT" class="btn-ghost border-paper/40 text-paper hover:border-copper-light hover:text-copper-light">Все сборки →</RouterLink>
        </div>

        <div v-if="productsPending" class="mt-8 h-[480px] animate-pulse bg-graphite" aria-busy="true" />
        <div v-else-if="productsState === 'error' && productsError" class="mt-8 bg-paper p-2 text-ink">
          <UiAlert title="Сборки не загрузились" :message="productsError.message" :code="productsError.code" :request-id="productsError.requestId">
            <button type="button" class="btn-secondary" @click="loadProducts">Повторить</button>
          </UiAlert>
        </div>
        <div v-else-if="flagship" class="mt-8 grid gap-6 lg:grid-cols-12 lg:gap-10">
          <RouterLink :to="`/products/${flagship.id}`" class="group relative block min-h-[420px] overflow-hidden rounded-2xl bg-graphite lg:col-span-7 lg:min-h-[620px]">
            <picture class="contents">
              <source v-if="webpSrc(flagship.imageUrl)" :srcset="webpSrc(flagship.imageUrl) ?? undefined" type="image/webp" />
              <img :src="flagship.imageUrl ?? ''" :alt="flagship.name" class="h-full w-full object-cover transition-transform duration-1000 group-hover:scale-[1.025]" loading="lazy" decoding="async" />
            </picture>
            <span class="absolute left-5 top-5 font-mono text-[10px] uppercase tracking-[0.2em] text-paper/70">01 / Flagship</span>
            <span class="glass-dark absolute bottom-5 left-5 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.15em] text-paper">{{ flagship.name }}</span>
          </RouterLink>

          <div class="flex flex-col justify-between lg:col-span-5">
            <div>
              <p class="font-mono text-[10px] uppercase tracking-[0.18em] text-copper-light">{{ flagship.brand }} / {{ flagship.stock > 0 ? 'В наличии' : 'Под заказ' }}</p>
              <h3 class="mt-4 font-display text-[clamp(2.2rem,4vw,4.2rem)] uppercase leading-[0.92] tracking-[-0.05em]">{{ flagship.name }}</h3>
              <p class="mt-5 max-w-md text-sm leading-6 text-paper/60">{{ flagship.description }}</p>
              <dl class="mt-8 border-t border-paper/15">
                <div v-for="spec in systemSpecs" :key="spec" class="spec-line border-paper/15 text-paper/70">
                  <dt class="font-mono text-[9px] uppercase tracking-[0.14em]">{{ spec.split(' — ')[0] }}</dt>
                  <dd class="text-right text-xs text-paper">{{ spec.split(' — ')[1] }}</dd>
                </div>
              </dl>
            </div>
            <div class="mt-8 flex flex-wrap items-end justify-between gap-5 border-t border-paper/15 pt-5">
              <p class="font-mono text-lg tracking-[-0.03em]">{{ formatMoney(flagship.price) }}</p>
              <RouterLink :to="`/products/${flagship.id}`" class="btn-primary bg-paper text-ink hover:bg-copper-light">Конфигурация ↗</RouterLink>
            </div>
          </div>
        </div>
        <div v-else class="mt-8 bg-paper p-2 text-ink">
          <UiEmpty title="Сборок пока нет" description="Готовые сборки появятся в каталоге позже." />
        </div>

        <div v-if="productsState === 'success' && builds.length > 1" class="mt-12 grid border-t border-paper/15 sm:grid-cols-2">
          <RouterLink v-for="(build, index) in builds.slice(1)" :key="build.id" :to="`/products/${build.id}`" class="group flex min-w-0 items-center gap-4 border-b border-paper/15 py-5 sm:odd:border-r sm:odd:pr-8 sm:even:pl-8">
            <span class="font-mono text-[10px] text-paper/35">{{ index + 2 }}</span>
            <picture class="contents">
              <source v-if="webpSrc(build.imageUrl)" :srcset="webpSrc(build.imageUrl) ?? undefined" type="image/webp" />
              <img :src="build.imageUrl ?? ''" :alt="build.name" class="h-16 w-20 object-cover" loading="lazy" />
            </picture>
            <span class="min-w-0 flex-1">
              <span class="block font-display text-base uppercase tracking-[-0.03em] group-hover:text-copper-light">{{ build.name }}</span>
              <span class="mt-1 block truncate font-mono text-[9px] uppercase tracking-[0.08em] text-paper/45">{{ build.specs?.gpu ?? build.tagline }}</span>
            </span>
            <span class="font-mono text-[10px]">{{ formatMoney(build.price) }}</span>
          </RouterLink>
        </div>
      </div>
    </section>

    <section class="border-b border-line">
      <div class="shell py-16 sm:py-24">
        <div class="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
          <div>
            <h2 class="display mt-4 text-[clamp(1.8rem,6vw,6.4rem)]">Категории.</h2>
          </div>
          <p class="max-w-xs text-sm leading-6 text-steel">Только то, что мы сами выбрали бы для рабочего компьютера.</p>
        </div>

        <div v-if="categoriesPending" class="mt-8 grid auto-rows-[minmax(220px,auto)] gap-3 md:grid-cols-12" aria-busy="true">
          <div
            v-for="index in 4"
            :key="index"
            class="animate-pulse rounded-2xl bg-paper-deep"
            :class="index === 0 ? 'md:col-span-7 md:row-span-2' : index === 1 ? 'md:col-span-5' : 'md:col-span-5 lg:col-span-4'"
          />
        </div>
        <UiAlert v-else-if="categoriesState === 'error' && categoriesError" class="mt-8" title="Категории не загрузились" :message="categoriesError.message" :code="categoriesError.code" :request-id="categoriesError.requestId">
          <button type="button" class="btn-secondary" @click="loadCategories">Повторить</button>
        </UiAlert>
        <div v-else-if="visibleCategories.length" class="mt-8 grid auto-rows-[minmax(220px,auto)] gap-3 md:grid-cols-12">
          <RouterLink
            v-for="(category, index) in visibleCategories"
            :key="category.slug"
            :to="`/products?category=${category.slug}`"
            class="group relative overflow-hidden rounded-2xl bg-paper-deep"
            :class="index === 0 ? 'md:col-span-7 md:row-span-2' : index === 1 ? 'md:col-span-5' : 'md:col-span-5 lg:col-span-4'"
          >
            <picture class="contents">
              <source v-if="webpSrc(CATEGORY_IMAGES[category.slug])" :srcset="webpSrc(CATEGORY_IMAGES[category.slug]) ?? undefined" type="image/webp" />
              <img :src="CATEGORY_IMAGES[category.slug]" :alt="category.label" class="h-full min-h-[220px] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" loading="lazy" />
            </picture>
            <div class="absolute inset-0 bg-gradient-to-t from-ink/65 via-ink/5 to-transparent" />
            <div class="absolute inset-x-4 bottom-4 flex items-end justify-between gap-4 text-paper">
              <div>
                <p class="font-mono text-[9px] uppercase tracking-[0.16em] text-paper/55">{{ category.count }} товаров</p>
                <h3 class="mt-1 font-display uppercase tracking-[-0.04em]" :class="index === 0 ? 'text-3xl sm:text-5xl' : 'text-xl sm:text-2xl'">{{ category.label }}</h3>
              </div>
              <span class="font-mono text-[10px]">{{ category.count }}</span>
            </div>
          </RouterLink>
        </div>
        <UiEmpty v-else class="mt-8" title="Категорий пока нет" description="Категории появятся после наполнения каталога." />
      </div>
    </section>

    <section class="border-b border-line">
      <div class="shell py-16 sm:py-24">
        <div class="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
          <div>
            <h2 class="display mt-4 text-[clamp(1.3rem,6vw,6.4rem)]">Комплектующие.</h2>
          </div>
          <RouterLink to="/products" class="btn-ghost">Весь каталог →</RouterLink>
        </div>

        <div v-if="productsPending" class="mt-8 grid gap-10 lg:grid-cols-12" aria-busy="true">
          <div class="aspect-[5/4] animate-pulse rounded-2xl bg-paper-deep lg:col-span-7" />
          <div class="flex flex-col gap-4 lg:col-span-5">
            <div v-for="index in 3" :key="index" class="h-20 animate-pulse rounded-2xl bg-paper-deep" />
          </div>
        </div>
        <UiAlert v-else-if="productsState === 'error' && productsError" class="mt-8" title="Комплектующие не загрузились" :message="productsError.message" :code="productsError.code" :request-id="productsError.requestId">
          <button type="button" class="btn-secondary" @click="loadProducts">Повторить</button>
        </UiAlert>
        <div v-else-if="featuredComponents.length" class="mt-8 grid gap-10 lg:grid-cols-12">
          <RouterLink :to="`/products/${featuredComponents[0]!.id}`" class="group lg:col-span-7">
            <div class="aspect-[5/4] overflow-hidden rounded-2xl bg-paper-deep">
              <picture class="contents">
                <source v-if="webpSrc(featuredComponents[0]!.imageUrl)" :srcset="webpSrc(featuredComponents[0]!.imageUrl) ?? undefined" type="image/webp" />
                <img :src="featuredComponents[0]!.imageUrl ?? ''" :alt="featuredComponents[0]!.name" class="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" loading="lazy" />
              </picture>
            </div>
            <div class="mt-4 flex items-start justify-between gap-5 border-t border-line pt-4">
              <div>
                <p class="eyebrow">{{ featuredComponents[0]!.brand }}</p>
                <h3 class="mt-1 font-display text-2xl uppercase tracking-[-0.04em]">{{ featuredComponents[0]!.name }}</h3>
              </div>
              <p class="font-mono text-sm">{{ formatMoney(featuredComponents[0]!.price) }}</p>
            </div>
          </RouterLink>

          <div class="flex flex-col justify-between lg:col-span-5">
            <RouterLink v-for="product in featuredComponents.slice(1)" :key="product.id" :to="`/products/${product.id}`" class="group flex items-center gap-4 border-t border-line py-4 first:border-t-0">
              <picture class="contents">
                <source v-if="webpSrc(product.imageUrl)" :srcset="webpSrc(product.imageUrl) ?? undefined" type="image/webp" />
                <img :src="product.imageUrl ?? ''" :alt="product.name" class="h-20 w-24 object-cover" loading="lazy" />
              </picture>
              <span class="min-w-0 flex-1">
                <span class="eyebrow block">{{ product.brand }}</span>
                <span class="mt-1 block font-display text-lg uppercase tracking-[-0.03em] group-hover:text-copper">{{ product.name }}</span>
                <span class="mt-1 block truncate text-xs text-steel">{{ product.tagline }}</span>
              </span>
              <span class="font-mono text-[10px]">{{ formatMoney(product.price) }}</span>
            </RouterLink>
          </div>
        </div>
        <UiEmpty v-else class="mt-8" title="Комплектующих пока нет" description="В каталоге пока нет компонентов." />
      </div>
    </section>

    <section id="about" class="bg-paper-deep">
      <div class="shell grid gap-10 py-16 sm:py-24 lg:grid-cols-12">
        <div class="lg:col-span-4">
          <p class="font-display text-2xl uppercase tracking-[-0.04em]">О нас</p>
        </div>
        <div class="lg:col-span-8">
          <h2 class="display text-[clamp(1.9rem,5.4vw,5.8rem)]">Каждая сборка<br />проходит путь.</h2>
          <div class="mt-10 grid gap-6 border-t border-ink/20 pt-6 sm:grid-cols-3">
            <div><p class="font-mono text-[10px] text-copper">Подбор</p><p class="mt-3 text-sm leading-6 text-steel">Конфигурация исходит из задачи, а не из списка популярных деталей.</p></div>
            <div><p class="font-mono text-[10px] text-copper">Сборка</p><p class="mt-3 text-sm leading-6 text-steel">Аккуратная компоновка, кабельный менеджмент, проверка совместимости.</p></div>
            <div><p class="font-mono text-[10px] text-copper">Проверка</p><p class="mt-3 text-sm leading-6 text-steel">Температуры, стабильность и поведение под нагрузкой до передачи.</p></div>
          </div>
        </div>
      </div>
    </section>

    <section class="border-t border-line">
      <div class="shell flex flex-wrap items-end justify-between gap-6 py-14 sm:py-20">
        <h2 class="display max-w-3xl text-[clamp(1.9rem,5.8vw,6rem)]">Соберите компьютер<br /><span class="text-copper">под свою задачу.</span></h2>
        <RouterLink to="/products" class="btn-primary">Перейти в каталог ↗</RouterLink>
      </div>
    </section>
  </div>
</template>
