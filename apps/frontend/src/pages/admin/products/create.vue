<script setup lang="ts">
defineOptions({ name: 'AdminProductCreateView' })

import { ref } from 'vue'
import { useRouter } from 'vue-router'

import AdminNav from '@/components/AdminNav.vue'
import ProductForm from '@/components/ProductForm.vue'
import { describeError } from '@/lib/error-message'
import type { UiError } from '@/lib/error-message'
import { createProduct } from '@/services/admin.service'
import { useAdminProductsStore } from '@/stores/admin-products'
import type { AdminProductInput } from '@/types/api'

const router = useRouter()
const store = useAdminProductsStore()

const submitting = ref(false)
const error = ref<UiError | null>(null)

async function submit(payload: AdminProductInput): Promise<void> {
  submitting.value = true
  error.value = null

  try {
    const product = await createProduct(payload)
    store.upsert(product)
    await router.push('/admin/products')
  } catch (caught) {
    error.value = describeError(caught)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="shell flex flex-col gap-10 py-10 sm:py-14">
    <header class="flex flex-col gap-2">
      <h1 class="display text-[clamp(2.2rem,4.6vw,4rem)]">Новый товар</h1>
      <p class="text-sm text-steel">Заполните карточку — позиция сразу появится в каталоге.</p>
    </header>

    <AdminNav />

    <ProductForm
      submit-label="Создать товар"
      :submitting="submitting"
      :error="error"
      @submit="submit"
      @cancel="router.push('/admin/products')"
    />
  </div>
</template>
