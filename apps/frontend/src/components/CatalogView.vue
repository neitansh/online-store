<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import ProductCard from '@/components/ProductCard.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import UiPagination from '@/components/UiPagination.vue'
import UiSelect from '@/components/ui/UiSelect.vue'
import { toApiClientError } from '@/lib/api-client'
import { rememberCatalogPath } from '@/lib/catalog-path'
import { describeError } from '@/lib/error-message'
import { fetchCategories } from '@/services/categories.service'
import { PRODUCT_SORT_LABELS, isProductSort, useCatalogStore } from '@/stores/catalog'
import { PRODUCT_CATEGORIES, PRODUCT_SORTS } from '@/types/api'
import type { CategoryDto, ProductCategory, ProductDto, ProductSort } from '@/types/api'

const catalog = useCatalogStore()
const route = useRoute()
const router = useRouter()
const {
  items,
  total,
  state,
  error,
  search,
  sort,
  page,
  totalPages,
  category,
  minPrice,
  maxPrice,
  inStock,
  isLoading,
  loadedKey,
  queryKey,
} = storeToRefs(catalog)

const categories = ref<CategoryDto[]>([])
const categoriesError = ref<string | null>(null)
const searchInput = ref(search.value)
const desktopSearch = ref<HTMLInputElement | null>(null)
const mobileSearch = ref<HTMLInputElement | null>(null)
const minInput = ref(minPrice.value)
const maxInput = ref(maxPrice.value)
const displayItems = ref<ProductDto[]>([])
const isSwapping = ref(false)
const hasResolvedInitial = ref(false)
const gridKey = ref(0)
let controller: AbortController | null = null
let categoriesController: AbortController | null = null
let swapTimer: number | null = null
let swapFrame: number | null = null
let swapToken = 0

const activeFilters = computed(() => {
  let count = 0
  if (search.value) count += 1
  if (category.value) count += 1
  if (minPrice.value || maxPrice.value) count += 1
  if (inStock.value) count += 1
  return count
})
const currentCategory = computed(
  () => categories.value.find((item) => item.slug === category.value) ?? null,
)
const sortOptions = PRODUCT_SORTS.map((value) => ({ value, label: PRODUCT_SORT_LABELS[value] }))
const allProductsCount = computed(() => categories.value.reduce((sum, item) => sum + item.count, 0))

watch(
  () => route.fullPath,
  (path) => {
    if (route.path === '/products') rememberCatalogPath(path)
  },
  { immediate: true },
)
function focusSearchFromRoute(): void {
  if (route.query.focus !== 'search') return

  const isMobile = window.matchMedia('(max-width: 1023px)').matches

  void nextTick(() => {
    const target = isMobile ? mobileSearch.value : desktopSearch.value
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' })

    const query = { ...route.query }
    delete query.focus
    void router.replace({ path: route.path, query })
  })
}

watch(() => route.query.focus, focusSearchFromRoute)

const isInitialLoading = computed(
  () =>
    error.value === null &&
    (!hasResolvedInitial.value || (state.value === 'loading' && displayItems.value.length === 0)),
)

function sameProducts(left: ProductDto[], right: ProductDto[]): boolean {
  return (
    left.length === right.length && left.every((product, index) => product.id === right[index]?.id)
  )
}

function clearSwapTimers(): void {
  if (swapTimer !== null) {
    window.clearTimeout(swapTimer)
    swapTimer = null
  }
  if (swapFrame !== null) {
    window.cancelAnimationFrame(swapFrame)
    swapFrame = null
  }
}

watch(items, (next) => {
  const token = ++swapToken
  clearSwapTimers()

  if (sameProducts(displayItems.value, next)) {
    displayItems.value = next
    return
  }

  if (displayItems.value.length === 0) {
    displayItems.value = next
    gridKey.value += 1
    return
  }

  isSwapping.value = true
  swapTimer = window.setTimeout(async () => {
    if (token !== swapToken) return
    displayItems.value = next
    gridKey.value += 1
    await nextTick()
    if (token !== swapToken) return
    swapFrame = window.requestAnimationFrame(() => {
      if (token !== swapToken) return
      isSwapping.value = false
      swapFrame = null
    })
    swapTimer = null
  }, 170)
})

function readPage(value: unknown): number {
  const raw = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isInteger(raw) && raw > 0 ? raw : 1
}

function readCategory(value: unknown): ProductCategory | '' {
  return typeof value === 'string' && (PRODUCT_CATEGORIES as readonly string[]).includes(value)
    ? (value as ProductCategory)
    : ''
}

function readPrice(value: unknown): string {
  if (typeof value !== 'string') return ''
  return /^\d+(\.\d{1,2})?$/.test(value) ? value : ''
}

function applyRouteQuery(resetPageOnCategoryChange = false): boolean {
  const rawQ = typeof route.query.q === 'string' ? route.query.q : ''
  const rawSort = route.query.sort
  const rawStock = route.query.stock
  const nextCategory = readCategory(route.query.category)
  const categoryChanged = nextCategory !== catalog.category
  catalog.setSearch(rawQ)
  catalog.setSort(isProductSort(rawSort) ? rawSort : 'newest')
  catalog.setCategory(nextCategory)
  catalog.setPriceRange(readPrice(route.query.min), readPrice(route.query.max))
  catalog.setInStock(rawStock === '1')
  catalog.setPage(categoryChanged && resetPageOnCategoryChange ? 1 : readPage(route.query.page))
  searchInput.value = catalog.search
  minInput.value = catalog.minPrice
  maxInput.value = catalog.maxPrice
  return categoryChanged
}

function syncRoute(): void {
  const query: Record<string, string> = {}
  if (catalog.search) query.q = catalog.search
  if (catalog.sort !== 'newest') query.sort = catalog.sort
  if (catalog.category) query.category = catalog.category
  if (catalog.minPrice) query.min = catalog.minPrice
  if (catalog.maxPrice) query.max = catalog.maxPrice
  if (catalog.inStock) query.stock = '1'
  if (catalog.page > 1) query.page = String(catalog.page)
  void router.replace({ path: route.path, query })
}

async function reload(): Promise<void> {
  controller?.abort()
  const request = new AbortController()
  controller = request
  await catalog.load(request.signal)
  if (request.signal.aborted) return
  if (readPage(route.query.page) !== catalog.page) syncRoute()
}

function submitSearch(): void {
  const next = searchInput.value.trim()
  if (next === catalog.search && catalog.page === 1) return
  catalog.setSearch(next)
  catalog.setPage(1)
  syncRoute()
  void reload()
}

function changeSort(value: string): void {
  if (!isProductSort(value) || value === catalog.sort) return
  catalog.setSort(value as ProductSort)
  catalog.setPage(1)
  syncRoute()
  void reload()
}

function chooseCategory(value: ProductCategory | ''): void {
  const sameCategory = value === catalog.category
  if (sameCategory && catalog.page === 1) return
  catalog.setCategory(value)
  catalog.setPage(1)
  syncRoute()
  void reload()
  if (sameCategory) window.scrollTo({ top: 0, behavior: 'smooth' })
}

function applyPrice(): void {
  const nextMin = minInput.value.trim()
  const nextMax = maxInput.value.trim()
  if (nextMin === catalog.minPrice && nextMax === catalog.maxPrice && catalog.page === 1) return
  catalog.setPriceRange(nextMin, nextMax)
  catalog.setPage(1)
  syncRoute()
  void reload()
}

function toggleStock(): void {
  catalog.setInStock(!inStock.value)
  catalog.setPage(1)
  syncRoute()
  void reload()
}

function changePage(next: number): void {
  catalog.setPage(next)
  syncRoute()
  void reload()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function resetFilters(): void {
  if (!activeFilters.value && catalog.sort === 'newest' && catalog.page === 1) return
  searchInput.value = ''
  minInput.value = ''
  maxInput.value = ''
  catalog.setSearch('')
  catalog.setCategory('')
  catalog.setPriceRange('', '')
  catalog.setInStock(false)
  catalog.setSort('newest')
  catalog.setPage(1)
  syncRoute()
  void reload()
}

async function loadCategories(): Promise<void> {
  categoriesController?.abort()
  const request = new AbortController()
  categoriesController = request
  categoriesError.value = null
  try {
    const result = await fetchCategories(request.signal)
    if (!request.signal.aborted) categories.value = result.items
  } catch (caught) {
    if (!request.signal.aborted && !toApiClientError(caught).isCanceled) {
      categoriesError.value = describeError(caught).message
    }
  }
}

watch(
  () => [
    route.query.q,
    route.query.sort,
    route.query.page,
    route.query.category,
    route.query.min,
    route.query.max,
    route.query.stock,
  ],
  () => {
    const before = `${catalog.search}|${catalog.sort}|${catalog.page}|${catalog.category}|${catalog.minPrice}|${catalog.maxPrice}|${catalog.inStock}`
    const categoryChanged = applyRouteQuery(true)
    const after = `${catalog.search}|${catalog.sort}|${catalog.page}|${catalog.category}|${catalog.minPrice}|${catalog.maxPrice}|${catalog.inStock}`
    if (categoryChanged && route.query.page) void syncRoute()
    if (before !== after || categoryChanged) void reload()
  },
)

onMounted(async () => {
  const categoriesPromise = loadCategories()
  applyRouteQuery()
  focusSearchFromRoute()

  if (loadedKey.value === queryKey.value && items.value.length > 0) {
    displayItems.value = [...items.value]
    gridKey.value += 1
  } else {
    await reload()
  }
  hasResolvedInitial.value = true
  await categoriesPromise
})
onBeforeUnmount(() => {
  controller?.abort()
  categoriesController?.abort()
  clearSwapTimers()
})
</script>

<template>
  <div class="shell flex flex-col gap-8 py-10 sm:py-14">
    <div
      class="flex flex-col gap-5 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <div>
        <h1 class="display catalog-title mt-3">{{ currentCategory?.label ?? 'Каталог' }}</h1>
        <p class="mt-4 min-h-12 max-w-xl text-sm leading-6 text-steel">
          {{
            currentCategory?.description ??
            'Сборки и компоненты для ежедневной и профессиональной работы.'
          }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-steel">
          <span>Сортировка</span>
          <UiSelect
            class="w-[9rem] lg:w-auto"
            :model-value="sort"
            :options="sortOptions"
            variant="minimal"
            label="Сортировка"
            @update:model-value="changeSort"
          />
        </div>
      </div>
    </div>

    <div class="grid gap-10 lg:grid-cols-12 lg:gap-12">
      <aside class="hidden lg:col-span-3 lg:block">
        <div class="sticky top-24 flex flex-col gap-8">
          <form role="search" @submit.prevent="submitSearch">
            <label class="eyebrow" for="catalog-search">Поиск</label>
            <div
              class="mt-2 flex items-center border-b border-ink/35 transition-colors focus-within:border-copper"
            >
              <input
                id="catalog-search"
                ref="desktopSearch"
                v-model="searchInput"
                type="search"
                placeholder="Название или характеристика"
                class="w-full bg-transparent py-3 text-sm placeholder:text-steel focus:outline-none"
              />
              <button
                type="submit"
                class="grid h-11 w-11 shrink-0 place-items-center text-sm"
                aria-label="Найти"
              >
                ↗
              </button>
            </div>
          </form>

          <fieldset>
            <legend class="eyebrow">Категории</legend>
            <div class="mt-3 flex flex-col">
              <button
                type="button"
                class="flex min-h-10 items-center justify-between border-b border-line py-2 text-left text-xs"
                :class="!category ? 'text-copper' : 'text-steel hover:text-ink'"
                @click="chooseCategory('')"
              >
                <span class="whitespace-nowrap">Все</span
                ><span class="shrink-0 font-mono text-[10px] tabular-nums">{{
                  allProductsCount
                }}</span>
              </button>
              <button
                v-for="item in categories.filter((entry) => entry.count > 0)"
                :key="item.slug"
                type="button"
                class="flex min-h-10 items-center justify-between border-b border-line py-2 text-left text-xs"
                :class="category === item.slug ? 'text-copper' : 'text-steel hover:text-ink'"
                @click="chooseCategory(item.slug)"
              >
                <span class="min-w-0 truncate whitespace-nowrap">{{ item.label }}</span><span
                  class="ml-3 shrink-0 font-mono text-[10px] tabular-nums"
                  >{{ item.count }}</span
                >
              </button>
            </div>
            <p v-if="categoriesError" class="field-message field-message--error mt-2">
              {{ categoriesError }}
            </p>
          </fieldset>

          <form @submit.prevent="applyPrice">
            <p class="eyebrow">Цена, ₽</p>
            <div class="mt-3 grid grid-cols-2 gap-3">
              <input
                v-model="minInput"
                class="field"
                inputmode="decimal"
                placeholder="от"
                aria-label="Минимальная цена"
              />
              <input
                v-model="maxInput"
                class="field"
                inputmode="decimal"
                placeholder="до"
                aria-label="Максимальная цена"
              />
            </div>
            <button
              type="submit"
              class="mt-3 min-h-11 w-full border border-line py-2 text-[10px] uppercase tracking-[0.14em] transition-colors hover:border-ink"
            >
              Применить
            </button>
          </form>

          <label class="flex min-h-11 cursor-pointer items-center gap-3 text-xs text-steel">
            <input
              type="checkbox"
              :checked="inStock"
              class="h-5 w-5 accent-[#b45c38]"
              @change="toggleStock"
            />
            Только в наличии
          </label>

          <button
            v-if="activeFilters"
            type="button"
            class="btn-ghost self-start"
            @click="resetFilters"
          >
            Сбросить фильтры ({{ activeFilters }})
          </button>
        </div>
      </aside>

      <div class="min-w-0 lg:col-span-9">
        <div id="mobile-filters" class="glass mb-6 bg-paper/90 p-5 sm:p-6 lg:hidden">
          <form role="search" class="flex gap-2" @submit.prevent="submitSearch">
            <input
              ref="mobileSearch"
              v-model="searchInput"
              type="search"
              placeholder="Поиск"
              aria-label="Поиск по каталогу"
              class="field focus:border-copper"
            />
            <button class="btn-primary px-4" type="submit">↗</button>
          </form>
          <div class="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              class="inline-flex min-h-11 items-center whitespace-nowrap border px-3 py-2 text-xs"
              :class="!category ? 'border-copper text-copper' : 'border-line'"
              @click="chooseCategory('')"
            >
              Все
            </button>
            <button
              v-for="item in categories.filter((entry) => entry.count > 0)"
              :key="item.slug"
              type="button"
              class="inline-flex min-h-11 items-center whitespace-nowrap border px-3 py-2 text-xs"
              :class="category === item.slug ? 'border-copper text-copper' : 'border-line'"
              @click="chooseCategory(item.slug)"
            >
              {{ item.label }}
            </button>
          </div>
          <div class="mt-4 flex gap-2 border-t border-ink/15 pt-4">
            <input
              v-model="minInput"
              class="field px-2.5 sm:px-4"
              inputmode="decimal"
              placeholder="Цена от"
              aria-label="Минимальная цена"
            />
            <input
              v-model="maxInput"
              class="field px-2.5 sm:px-4"
              inputmode="decimal"
              placeholder="до"
              aria-label="Максимальная цена"
            />
            <button type="button" class="btn-secondary px-4" @click="applyPrice">OK</button>
          </div>
          <label
            class="mt-2 flex min-h-11 items-center gap-2 border-t border-ink/15 pt-2 text-xs text-steel"
            ><input
              type="checkbox"
              :checked="inStock"
              class="h-5 w-5 accent-[#b45c38]"
              @change="toggleStock"
            />
            Только в наличии</label
          >
        </div>

        <div class="mb-5 flex flex-wrap items-center gap-2">
          <span
            v-if="search"
            class="border border-line px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em]"
            >q / {{ search }}</span
          >
          <span
            v-if="currentCategory"
            class="border border-line px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em]"
            >{{ currentCategory.label }}</span
          >
          <span
            v-if="inStock"
            class="border border-line px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em]"
            >в наличии</span
          >
          <span
            v-if="minPrice || maxPrice"
            class="border border-line px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em]"
            >{{ minPrice || '0' }}—{{ maxPrice || '∞' }} ₽</span
          >
          <span class="ml-auto font-mono text-[9px] uppercase tracking-[0.16em] text-steel"
            >Найдено: {{ total }}</span
          >
        </div>

        <div
          v-if="isInitialLoading"
          class="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3"
          aria-busy="true"
        >
          <div v-for="index in 6" :key="index" class="space-y-3">
            <div class="aspect-[4/3] animate-pulse bg-paper-deep" />
            <div class="h-3 w-2/3 animate-pulse bg-paper-deep" />
            <div class="h-3 w-1/3 animate-pulse bg-paper-deep" />
          </div>
        </div>

        <UiAlert
          v-else-if="error"
          title="Каталог не загрузился"
          :message="error.message"
          :code="error.code"
          :request-id="error.requestId"
        >
          <button type="button" class="btn-secondary" :disabled="isLoading" @click="reload">
            {{ isLoading ? 'Повторяем…' : 'Повторить' }}
          </button>
        </UiAlert>

        <template v-else-if="displayItems.length > 0">
          <div
            :key="gridKey"
            class="catalog-grid grid grid-cols-1 gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3"
            :class="{ 'catalog-grid--leaving': isSwapping }"
            :aria-busy="isLoading"
          >
            <ProductCard
              v-for="(product, index) in displayItems"
              :key="product.id"
              class="catalog-card"
              :style="{ '--catalog-index': index }"
              :product="product"
              :eager="index < 3"
              :priority="index === 0"
            />
          </div>
          <div class="mt-12">
            <UiPagination
              :page="page"
              :total-pages="totalPages"
              :disabled="isLoading || isSwapping"
              @change="changePage"
            />
          </div>
        </template>

        <UiEmpty
          v-else
          title="Ничего не найдено"
          description="Измените запрос или сбросьте фильтры — каталог покажет доступные объекты."
        >
          <button v-if="activeFilters" type="button" class="btn-secondary" @click="resetFilters">
            Сбросить фильтры
          </button>
        </UiEmpty>
      </div>
    </div>
  </div>
</template>
