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
import { fetchAdminProduct, updateProduct } from '@/services/admin.service'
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
  controller?.abort()
  const request = new AbortController()
  controller = request
  state.value = 'loading'
  loadError.value = null

  try {
    const loaded = await fetchAdminProduct(productId.value, request.signal)
    if (request.signal.aborted) return
    product.value = loaded
    state.value = 'success'
  } catch (caught) {
    const apiError = toApiClientError(caught)
    if (apiError.isCanceled || request.signal.aborted) {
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
      <h1 class="display text-[clamp(1.35rem,6vw,4rem)]">Редактирование товара</h1>
      <p class="text-sm text-steel">Изменения применяются к карточке в каталоге.</p>
    </header>

    <AdminNav />

    <div
      v-if="state === 'loading'"
      class="h-64 animate-pulse rounded-none bg-paper-deep"
      aria-busy="true"
    ></div>

    <UiAlert
      v-else-if="state === 'error' && loadError"
      title="Товар не загрузился"
      :message="loadError.message"
      :code="loadError.code"
      :request-id="loadError.requestId"
    >
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-secondary" @click="load">Повторить</button>
        <button
          type="button"
          class="min-h-11 rounded-none bg-error px-3 py-1.5 text-sm font-medium text-white transition hover:bg-error/85"
          @click="router.push('/admin/products')"
        >
          К списку товаров
        </button>
      </div>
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
