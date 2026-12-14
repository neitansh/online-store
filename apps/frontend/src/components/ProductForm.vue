<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

import UiAlert from '@/components/UiAlert.vue'
import FieldMessage from '@/components/ui/FieldMessage.vue'
import UiSelect from '@/components/ui/UiSelect.vue'
import { CATEGORY_LABELS } from '@/lib/catalog'
import type { UiError } from '@/lib/error-message'
import { isValidMoneyInput, normalizeMoneyInput } from '@/lib/money'
import type { AdminProductInput, ProductCategory, ProductDto } from '@/types/api'

const props = defineProps<{ initial?: ProductDto | null; submitting?: boolean; error?: UiError | null; submitLabel: string }>()
const emit = defineEmits<{ submit: [payload: AdminProductInput]; cancel: [] }>()
const categories = Object.entries(CATEGORY_LABELS) as Array<[ProductCategory, string]>
const categoryOptions = categories.map(([value, label]) => ({ value, label }))
const form = reactive({ name: '', description: '', price: '', imageUrl: '', stock: 0, isActive: true, category: 'OTHER' as ProductCategory, brand: '', tagline: '', isFeatured: false })
const touched = ref(false)

watch(() => props.initial, (product) => {
  if (!product) return
  Object.assign(form, {
    name: product.name, description: product.description ?? '', price: product.price,
    imageUrl: product.imageUrl ?? '', stock: product.stock, isActive: product.isActive,
    category: product.category, brand: product.brand ?? '', tagline: product.tagline ?? '', isFeatured: product.isFeatured,
  })
}, { immediate: true })

const nameError = computed(() => !form.name.trim() ? 'Укажите название' : form.name.trim().length > 255 ? 'Не более 255 символов' : null)
const priceError = computed(() => !form.price.trim() ? 'Укажите цену' : isValidMoneyInput(form.price) ? null : 'Формат: 1999 или 1999.99')
const imageUrlError = computed(() => { const value = form.imageUrl.trim(); return !value || /^(https?:\/\/|\/)/i.test(value) ? null : 'URL или путь /products/…' })
const stockError = computed(() => { const value = Number(form.stock); return !Number.isInteger(value) || value < 0 ? 'Целое число не меньше 0' : value > 1_000_000 ? 'Не больше 1 000 000' : null })
const isValid = computed(() => !nameError.value && !priceError.value && !imageUrlError.value && !stockError.value)

function selectCategory(value: string): void { form.category = value as ProductCategory }

function submit(): void {
  touched.value = true
  if (!isValid.value || props.submitting) return
  emit('submit', {
    name: form.name.trim(), description: form.description.trim() || null,
    price: normalizeMoneyInput(form.price), imageUrl: form.imageUrl.trim() || null,
    stock: Number(form.stock), isActive: form.isActive, category: form.category,
    brand: form.brand.trim() || null, tagline: form.tagline.trim() || null, isFeatured: form.isFeatured,
  })
}
</script>

<template>
  <form class="flex flex-col gap-8 rounded-2xl border border-line p-5 sm:p-8" novalidate @submit.prevent="submit">
    <UiAlert v-if="error" title="Не удалось сохранить товар" :message="error.message" :code="error.code" :request-id="error.requestId" />
    <div class="grid gap-6 sm:grid-cols-2">
      <label class="flex flex-col gap-2"><span class="eyebrow">Название</span><input v-model="form.name" type="text" maxlength="255" class="field" :aria-invalid="touched && !!nameError" /><FieldMessage :message="touched ? nameError : null" /></label>
      <div class="flex flex-col gap-2"><span class="eyebrow">Категория</span><UiSelect :model-value="form.category" :options="categoryOptions" label="Категория" @update:model-value="selectCategory" /></div>
    </div>
    <label class="flex flex-col gap-2"><span class="eyebrow">Короткая подпись</span><input v-model="form.tagline" type="text" maxlength="180" class="field" placeholder="Одна точная фраза о продукте" /></label>
    <label class="flex flex-col gap-2"><span class="eyebrow">Описание</span><textarea v-model="form.description" rows="5" maxlength="5000" class="field"></textarea></label>
    <div class="grid gap-6 sm:grid-cols-2">
      <label class="flex flex-col gap-2"><span class="eyebrow">Бренд</span><input v-model="form.brand" type="text" maxlength="80" class="field" placeholder="PC STORE" /></label>
      <label class="flex flex-col gap-2"><span class="eyebrow">Ссылка на изображение</span><input v-model="form.imageUrl" type="text" class="field" placeholder="/products/object.webp" /><FieldMessage :message="touched ? imageUrlError : null" /></label>
    </div>
    <div class="grid gap-6 sm:grid-cols-2">
      <label class="flex flex-col gap-2"><span class="eyebrow">Цена, ₽</span><input v-model="form.price" type="text" inputmode="decimal" class="field" placeholder="1999.00" /><FieldMessage :message="touched ? priceError : null" /></label>
      <label class="flex flex-col gap-2"><span class="eyebrow">Остаток на складе</span><input v-model.number="form.stock" type="number" min="0" step="1" class="field" /><FieldMessage :message="touched ? stockError : null" /></label>
    </div>
    <div class="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <label class="flex min-h-11 items-center gap-2"><input v-model="form.isActive" type="checkbox" class="h-5 w-5 accent-[#b45c38]" /> Активен в каталоге</label>
      <label class="flex min-h-11 items-center gap-2"><input v-model="form.isFeatured" type="checkbox" class="h-5 w-5 accent-[#b45c38]" /> Рекомендуемый товар</label>
    </div>
    <div class="flex flex-wrap gap-3 border-t border-line pt-5">
      <button type="submit" class="btn-primary" :disabled="submitting || (touched && !isValid)">{{ submitting ? 'Сохраняем…' : submitLabel }}</button>
      <button type="button" class="btn-secondary" :disabled="submitting" @click="emit('cancel')">Отмена</button>
    </div>
  </form>
</template>
