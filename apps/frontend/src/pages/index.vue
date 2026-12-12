<script setup lang="ts">
defineOptions({ name: 'HomeView' })

import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'

import ProductCard from '@/components/ProductCard.vue'
import { useCatalogStore } from '@/stores/catalog'
import { useHealthStore } from '@/stores/health'

const health = useHealthStore()
const catalog = useCatalogStore()

const { state: healthState, data: healthData, error: healthError, errorCode } = storeToRefs(health)
const { state: catalogState, items, total, error: catalogError } = storeToRefs(catalog)

const healthBadge = computed(() => {
  if (healthState.value === 'success') {
    return { label: 'API доступен', tone: 'ok' as const }
  }
  if (healthState.value === 'error') {
    return { label: 'API недоступен', tone: 'bad' as const }
  }
  if (healthState.value === 'loading') {
    return { label: 'Проверка…', tone: 'idle' as const }
  }
  return { label: 'Не проверено', tone: 'idle' as const }
})

const databaseBadge = computed(() => {
  const status = healthData.value?.database.status
  if (status === 'up') {
    return { label: 'БД работает', tone: 'ok' as const }
  }
  if (status === 'down') {
    return { label: 'БД недоступна', tone: 'bad' as const }
  }
  return { label: 'БД: нет данных', tone: 'idle' as const }
})

const badgeClass = {
  ok: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  bad: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  idle: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
}

const uptime = computed(() => {
  const seconds = healthData.value?.uptime
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    return '—'
  }

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) {
    return `${hours} ч ${minutes} мин`
  }
  return `${minutes} мин ${Math.floor(seconds % 60)} с`
})

function refreshAll() {
  void health.load()
  void catalog.load()
}

onMounted(refreshAll)
</script>

<template>
  <div class="flex flex-col gap-8">
    <section class="flex flex-col gap-3">
      <p class="text-sm font-medium tracking-wide text-indigo-600 uppercase">Витрина</p>
      <h1 class="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Online Store</h1>
      <p class="max-w-2xl text-base text-slate-600">
        Каталог товаров и состояние сервисов. Данные загружаются напрямую из API
        <code class="rounded bg-slate-200 px-1.5 py-0.5 text-sm text-slate-800">/api</code>.
      </p>
      <div>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus-visible:outline-indigo-600 active:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="healthState === 'loading' || catalogState === 'loading'"
          @click="refreshAll"
        >
          {{
            healthState === 'loading' || catalogState === 'loading'
              ? 'Обновляем…'
              : 'Обновить данные'
          }}
        </button>
      </div>
    </section>

    <section
      class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      aria-labelledby="status-heading"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="status-heading" class="text-lg font-semibold text-slate-900">
          Статус API и базы данных
        </h2>
        <span
          class="rounded-full px-2.5 py-1 text-xs font-medium"
          :class="badgeClass[healthBadge.tone]"
        >
          {{ healthBadge.label }}
        </span>
      </div>

      <div v-if="healthState === 'loading'" class="mt-4 space-y-2" aria-busy="true">
        <div class="h-4 w-2/3 animate-pulse rounded bg-slate-200"></div>
        <div class="h-4 w-1/2 animate-pulse rounded bg-slate-200"></div>
      </div>

      <div v-else-if="healthState === 'error'" class="mt-4 rounded-lg bg-rose-50 p-4 text-sm">
        <p class="font-medium text-rose-800">Не удалось получить статус сервиса</p>
        <p class="mt-1 text-rose-700">{{ healthError }}</p>
        <p v-if="errorCode" class="mt-1 font-mono text-xs text-rose-600">Код: {{ errorCode }}</p>
      </div>

      <dl v-else-if="healthData" class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt class="text-xs font-medium tracking-wide text-slate-500 uppercase">Состояние</dt>
          <dd class="mt-1 text-sm font-medium text-slate-900">{{ healthData.status }}</dd>
        </div>
        <div>
          <dt class="text-xs font-medium tracking-wide text-slate-500 uppercase">База данных</dt>
          <dd class="mt-1 flex items-center gap-2">
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              :class="badgeClass[databaseBadge.tone]"
            >
              {{ databaseBadge.label }}
            </span>
            <span class="text-sm text-slate-600">{{ healthData.database.latencyMs }} мс</span>
          </dd>
        </div>
        <div>
          <dt class="text-xs font-medium tracking-wide text-slate-500 uppercase">Uptime</dt>
          <dd class="mt-1 text-sm text-slate-900">{{ uptime }}</dd>
        </div>
        <div>
          <dt class="text-xs font-medium tracking-wide text-slate-500 uppercase">Версия</dt>
          <dd class="mt-1 font-mono text-sm text-slate-900">{{ healthData.version }}</dd>
        </div>
      </dl>

      <p v-else class="mt-4 text-sm text-slate-500">Статус ещё не запрашивался.</p>
    </section>

    <section aria-labelledby="catalog-heading">
      <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="catalog-heading" class="text-lg font-semibold text-slate-900">Товары</h2>
        <p v-if="catalogState === 'success'" class="text-sm text-slate-500">Всего: {{ total }}</p>
      </div>

      <div v-if="catalogState === 'loading'" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="index in 3"
          :key="index"
          class="h-64 animate-pulse rounded-xl border border-slate-200 bg-white"
          aria-hidden="true"
        ></div>
      </div>

      <div
        v-else-if="catalogState === 'error'"
        class="rounded-xl border border-rose-200 bg-rose-50 p-5"
      >
        <p class="font-medium text-rose-800">Товары не загрузились</p>
        <p class="mt-1 text-sm text-rose-700">{{ catalogError }}</p>
        <button
          type="button"
          class="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-rose-700"
          @click="catalog.load()"
        >
          Повторить
        </button>
      </div>

      <div
        v-else-if="catalogState === 'success' && items.length === 0"
        class="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center"
      >
        <p class="text-base font-medium text-slate-800">Товаров пока нет</p>
        <p class="mt-1 text-sm text-slate-500">API вернул пустой список.</p>
      </div>

      <ul v-else-if="items.length > 0" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="product in items" :key="product.id">
          <ProductCard :product="product" />
        </li>
      </ul>

      <p v-else class="text-sm text-slate-500">Каталог ещё не загружался.</p>
    </section>
  </div>
</template>
