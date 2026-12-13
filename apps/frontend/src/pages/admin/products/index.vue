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
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { formatMoney } from '@/lib/money'
import { deleteProduct } from '@/services/admin.service'
import { useAdminProductsStore } from '@/stores/admin-products'
import type { ProductDto } from '@/types/api'

const store = useAdminProductsStore()
const { items, state, error, total, page, totalPages } = storeToRefs(store)
const isLoading = computed(() => state.value === 'loading')
const isInitialLoading = computed(() => isLoading.value && items.value.length === 0)

const confirmDeleteId = ref<string | null>(null)
const deletingId = ref<string | null>(null)
const actionError = ref<UiError | null>(null)

let controller: AbortController | null = null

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

async function confirmDelete(product: ProductDto): Promise<void> {
  if (deletingId.value !== null) {
    return
  }

  deletingId.value = product.id
  actionError.value = null

  try {
    await deleteProduct(product.id)
    store.removeById(product.id)
    confirmDeleteId.value = null
  } catch (caught) {
    actionError.value = describeError(caught)
  } finally {
    deletingId.value = null
  }
}

onMounted(load)
onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-col gap-2">
        <h1 class="display text-[clamp(2.2rem,4.6vw,4rem)]">Товары</h1>
        <p class="text-sm text-steel">Всего позиций: {{ total }}</p>
      </div>
      <RouterLink
        to="/admin/products/create"
        class="rounded-none bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-copper"
      >
        Новый товар
      </RouterLink>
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
      <div v-for="index in 4" :key="index" class="h-16 animate-pulse rounded-none bg-slate-200"></div>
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
        class="rounded-none bg-error px-3 py-1.5 text-sm font-medium text-white transition hover:bg-error/85"
        @click="load"
      >
        Повторить
      </button>
    </UiAlert>

    <UiEmpty
      v-else-if="state === 'success' && items.length === 0"
      title="Товаров нет"
      description="Создайте первую позицию каталога."
    >
      <RouterLink
        to="/admin/products/create"
        class="rounded-none bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-copper"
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

          <div class="flex items-center gap-2">
            <RouterLink
              :to="`/admin/products/${product.id}`"
              class="rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:border-copper hover:text-copper"
            >
              Изменить
            </RouterLink>

            <template v-if="confirmDeleteId === product.id">
              <button
                type="button"
                class="rounded-none bg-error px-3 py-1.5 text-xs font-medium text-white transition hover:bg-error/85"
                :disabled="deletingId === product.id"
                @click="confirmDelete(product)"
              >
                {{ deletingId === product.id ? 'Удаляем…' : 'Точно удалить' }}
              </button>
              <button
                type="button"
                class="rounded-none border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-paper-deep"
                @click="confirmDeleteId = null"
              >
                Отмена
              </button>
            </template>
            <button
              v-else
              type="button"
              class="rounded-none border border-error/30 px-3 py-1.5 text-xs font-medium text-error transition hover:bg-error/10"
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
