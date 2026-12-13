<script setup lang="ts">
defineOptions({ name: 'AdminProductEditView' })

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AdminNav from '@/components/AdminNav.vue'
import ProductForm from '@/components/ProductForm.vue'
import UiAlert from '@/components/UiAlert.vue'
import { toApiClientError } from '@/lib/api-client'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { updateProduct } from '@/services/admin.service'
import { fetchProduct } from '@/services/products.service'
import { useAdminProductsStore } from '@/stores/admin-products'
import type { AdminProductInput, ProductDto } from '@/types/api'
import type { RequestState } from '@/types/request'

const route = useRoute()
const router = useRouter()
const store = useAdminProductsStore()

const product = ref<ProductDto | null>(null)
const state = ref<RequestState>('idle')
const loadError = ref<UiError | null>(null)
const saveError = ref<UiError | null>(null)
const submitting = ref(false)

let controller: AbortController | null = null

const productId = computed(() => {
  const raw = route.params.id
  return Array.isArray(raw) ? (raw[0] ?? '') : raw
})

async function load(): Promise<void> {
  const cached = store.findById(productId.value)
  if (cached) {
    product.value = cached
    state.value = 'success'
    return
  }

  controller?.abort()
  controller = new AbortController()
  state.value = 'loading'
  loadError.value = null

  try {
    product.value = await fetchProduct(productId.value, controller.signal)
    state.value = 'success'
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled) {
      return
    }

    product.value = null
    loadError.value = describeError(caught)
    state.value = 'error'
  }
}

async function submit(payload: AdminProductInput): Promise<void> {
  if (!product.value) {
    return
  }

  submitting.value = true
  saveError.value = null

  try {
    const updated = await updateProduct(product.value.id, payload)
    store.upsert(updated)
    await router.push('/admin/products')
  } catch (caught) {
    saveError.value = describeError(caught)
  } finally {
    submitting.value = false
  }
}

watch(
  () => route.params.id,
  () => {
    void load()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-col gap-2">
      <h1 class="display text-[clamp(2.2rem,4.6vw,4rem)]">Редактирование товара</h1>
      <p class="text-sm text-steel">Изменения применяются к карточке в каталоге.</p>
    </header>

    <AdminNav />

    <div
      v-if="state === 'loading'"
      class="h-64 animate-pulse rounded-none bg-slate-200"
      aria-busy="true"
    ></div>

    <UiAlert
      v-else-if="state === 'error' && loadError"
      title="Товар не загрузился"
      :message="loadError.message"
      :code="loadError.code"
      :request-id="loadError.requestId"
    >
      <p class="text-xs">
        Карточки со статусом «Скрыт» недоступны через публичный API — открывайте их из списка
        товаров админки.
      </p>
      <button
        type="button"
        class="mt-2 rounded-none bg-error px-3 py-1.5 text-sm font-medium text-white transition hover:bg-error/85"
        @click="router.push('/admin/products')"
      >
        К списку товаров
      </button>
    </UiAlert>

    <ProductForm
      v-else-if="product"
      :initial="product"
      submit-label="Сохранить изменения"
      :submitting="submitting"
      :error="saveError"
      @submit="submit"
      @cancel="router.push('/admin/products')"
    />
  </div>
</template>
