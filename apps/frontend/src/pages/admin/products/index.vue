<script setup lang="ts">
defineOptions({ name: 'AdminProductsView' })

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { storeToRefs } from 'pinia'

import AdminNav from '@/components/AdminNav.vue'
import ProductImage from '@/components/ProductImage.vue'
import UiAlert from '@/components/UiAlert.vue'
import UiEmpty from '@/components/UiEmpty.vue'
import UiPagination from '@/components/UiPagination.vue'
import UiSelect from '@/components/ui/UiSelect.vue'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { formatMoney } from '@/lib/money'
import { useAdminProductsStore } from '@/stores/admin-products'
import type { AdminProductStatus, ProductDto } from '@/types/api'

const store = useAdminProductsStore()
const { items, state, error, total, page, totalPages, status } = storeToRefs(store)
const isLoading = computed(() => state.value === 'loading')
const isInitialLoading = computed(() => isLoading.value && items.value.length === 0)

const statusOptions = [
  { value: 'all', label: 'Все товары' },
  { value: 'active', label: 'Активные' },
  { value: 'inactive', label: 'Скрытые' },
]

const confirmDeleteId = ref<string | null>(null)
const deletingId = ref<string | null>(null)
const restoringId = ref<string | null>(null)
const actionError = ref<UiError | null>(null)

let controller: AbortController | null = null

function isStatusFilter(value: string): value is AdminProductStatus {
  return value === 'all' || value === 'active' || value === 'inactive'
}

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  await store.load(controller.signal)
}

async function changePage(next: number): Promise<void> {
  confirmDeleteId.value = null
  store.setPage(next)
  await load()
}

async function changeStatus(value: string): Promise<void> {
  if (!isStatusFilter(value)) {
    return
  }

  confirmDeleteId.value = null
  actionError.value = null
  store.setStatus(value)
  await load()
}

async function confirmDelete(product: ProductDto): Promise<void> {
  if (deletingId.value !== null || restoringId.value !== null) {
    return
  }

  deletingId.value = product.id
  actionError.value = null

  try {
    await store.remove(product.id)
    confirmDeleteId.value = null
    await load()
  } catch (caught) {
    actionError.value = describeError(caught)
  } finally {
    deletingId.value = null
  }
}

async function confirmRestore(product: ProductDto): Promise<void> {
  if (restoringId.value !== null || deletingId.value !== null) {
    return
  }

  restoringId.value = product.id
  actionError.value = null
  confirmDeleteId.value = null

  try {
    await store.restore(product.id)
    await load()
  } catch (caught) {
    actionError.value = describeError(caught)
  } finally {
    restoringId.value = null
  }
}

onMounted(load)
onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div class="flex flex-col gap-2">
        <h1 class="display text-[clamp(1.35rem,6vw,4rem)]">Товары</h1>
        <p class="text-sm text-steel">Всего позиций: {{ total }}</p>
      </div>
      <div class="flex flex-wrap items-end gap-4">
        <div class="flex flex-col gap-1 text-sm">
          <span class="font-medium text-ink">Статус</span>
          <UiSelect
            :model-value="status"
            :options="statusOptions"
            variant="compact"
            label="Статус товара"
            @update:model-value="changeStatus"
          />
        </div>
        <RouterLink
          to="/admin/products/create"
          class="inline-flex min-h-11 items-center rounded-none bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-copper"
        >
          Новый товар
        </RouterLink>
      </div>
    </header>

    <AdminNav />

    <UiAlert
      v-if="actionError"
      title="Действие не выполнено"
      :message="actionError.message"
      :code="actionError.code"
      :request-id="actionError.requestId"
    />

    <div v-if="isInitialLoading" class="space-y-3" aria-busy="true">
      <div v-for="index in 4" :key="index" class="h-16 animate-pulse rounded-none bg-paper-deep"></div>
    </div>

    <UiAlert
      v-else-if="state === 'error' && error"
      title="Список товаров не загрузился"
      :message="error.message"
      :code="error.code"
      :request-id="error.requestId"
    >
      <button
        type="button"
        class="min-h-11 rounded-none bg-error px-3 py-1.5 text-sm font-medium text-white transition hover:bg-error/85"
        @click="load"
      >
        Повторить
      </button>
    </UiAlert>

    <UiEmpty
      v-else-if="state === 'success' && items.length === 0"
      title="Товаров нет"
      :description="status === 'all' ? 'Создайте первую позицию каталога.' : 'Под выбранный фильтр товары не найдены.'"
    >
      <RouterLink
        v-if="status === 'all'"
        to="/admin/products/create"
        class="inline-flex min-h-11 items-center rounded-none bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-copper"
      >
        Создать товар
      </RouterLink>
    </UiEmpty>

    <template v-else-if="items.length > 0">
      <ul class="divide-y divide-line rounded-none border border-line bg-paper" :aria-busy="isLoading">
        <li
          v-for="product in items"
          :key="product.id"
          class="flex flex-wrap items-center gap-3 p-3"
        >
          <div class="h-14 w-14 shrink-0 overflow-hidden rounded-none border border-line">
            <ProductImage :src="product.imageUrl" :alt="product.name" />
          </div>

          <div class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm font-medium text-ink">{{ product.name }}</span>
            <span class="text-xs text-steel">
              {{ formatMoney(product.price) }} · остаток {{ product.stock }}
            </span>
          </div>

          <span
            class="rounded-full px-2 py-0.5 text-xs font-medium"
            :class="
              product.isActive ? 'bg-success/10 text-success' : 'bg-paper-deep text-steel'
            "
          >
            {{ product.isActive ? 'Активен' : 'Скрыт' }}
          </span>

          <div class="flex flex-wrap items-center gap-2">
            <RouterLink
              :to="`/admin/products/${product.id}`"
              class="inline-flex min-h-11 items-center rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:border-copper hover:text-copper lg:min-h-0"
            >
              Изменить
            </RouterLink>

            <button
              v-if="!product.isActive"
              type="button"
              class="min-h-11 rounded-none border border-success/30 px-3 py-1.5 text-xs font-medium text-success transition hover:bg-success/10 disabled:opacity-45 lg:min-h-0"
              :disabled="restoringId === product.id || deletingId !== null"
              @click="confirmRestore(product)"
            >
              {{ restoringId === product.id ? 'Восстанавливаем…' : 'Восстановить' }}
            </button>

            <template v-if="confirmDeleteId === product.id">
              <button
                type="button"
                class="min-h-11 rounded-none bg-error px-3 py-1.5 text-xs font-medium text-white transition hover:bg-error/85 lg:min-h-0"
                :disabled="deletingId === product.id || restoringId !== null"
                @click="confirmDelete(product)"
              >
                {{ deletingId === product.id ? 'Удаляем…' : 'Точно удалить' }}
              </button>
              <button
                type="button"
                class="min-h-11 rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-paper-deep lg:min-h-0"
                @click="confirmDeleteId = null"
              >
                Отмена
              </button>
            </template>
            <button
              v-else
              type="button"
              class="min-h-11 rounded-none border border-error/30 px-3 py-1.5 text-xs font-medium text-error transition hover:bg-error/10 lg:min-h-0"
              @click="confirmDeleteId = product.id"
            >
              Удалить
            </button>
          </div>
        </li>
      </ul>

      <UiPagination
        :page="page"
        :total-pages="totalPages"
        :disabled="isLoading"
        @change="changePage"
      />
    </template>
  </div>
</template>
