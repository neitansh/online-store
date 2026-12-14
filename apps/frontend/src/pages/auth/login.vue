<script setup lang="ts">
defineOptions({ name: 'LoginView' })

import { computed, reactive, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import FieldMessage from '@/components/ui/FieldMessage.vue'
import PasswordInput from '@/components/ui/PasswordInput.vue'
import UiAlert from '@/components/UiAlert.vue'
import { safeRedirect } from '@/router/guards'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore(); const route = useRoute(); const router = useRouter()
const form = reactive({ email: '', password: '' })
const touched = ref(false); const submitting = ref(false)

const emailError = computed(() => !form.email.trim() ? 'Укажите email' : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? null : 'Некорректный email')
const passwordError = computed(() => (form.password.length === 0 ? 'Укажите пароль' : null))
const isValid = computed(() => emailError.value === null && passwordError.value === null)

async function submit(): Promise<void> {
  touched.value = true
  if (!isValid.value || submitting.value) return
  submitting.value = true
  const ok = await auth.login({ email: form.email.trim(), password: form.password })
  submitting.value = false
  if (!ok) return
  await router.push(safeRedirect(route.query.redirect) ?? '/')
}
</script>

<template>
  <div class="shell grid gap-10 py-12 lg:min-h-[860px] lg:grid-cols-12 lg:items-stretch lg:py-20">
    <section class="min-w-0 lg:col-span-6 lg:pr-12">
      <h1 class="display mt-4 text-[clamp(2.2rem,8.8vw,4.8rem)]">Вход.</h1>
      <p class="mt-5 max-w-md text-sm leading-6 text-steel">Войдите, чтобы продолжить выбор, увидеть сохранённую корзину и историю заказов.</p>

      <UiAlert v-if="auth.error" class="mt-8" title="Не удалось войти" :message="auth.error.message" :code="auth.error.code" :request-id="auth.error.requestId" />

      <form class="mt-9 flex flex-col gap-7" novalidate @submit.prevent="submit">
        <label class="flex flex-col gap-2"><span class="eyebrow">Email</span><input v-model="form.email" type="email" autocomplete="email" required class="min-h-11 border-b border-ink/30 bg-transparent py-2 text-lg focus:border-copper focus:outline-none" :aria-invalid="touched && !!emailError" /><FieldMessage :message="touched ? emailError : null" /></label>
        <label class="flex flex-col gap-2"><span class="eyebrow">Пароль</span><PasswordInput v-model="form.password" autocomplete="current-password" :invalid="touched && !!passwordError" /><FieldMessage :message="touched ? passwordError : null" /></label>
        <div class="flex flex-col items-start gap-4">
          <button type="submit" class="btn-primary" :disabled="submitting || auth.loading">{{ submitting ? 'Входим…' : 'Войти ↗' }}</button>
          <p class="text-xs text-steel">Нет аккаунта? <RouterLink to="/auth/register" class="underline underline-offset-4 hover:text-copper">Создать</RouterLink></p>
        </div>
      </form>
    </section>

    <aside class="relative hidden min-h-full overflow-hidden rounded-2xl bg-ink lg:col-span-6 lg:block">
      <picture class="block h-full w-full">
        <source srcset="/products/build-monolith-600.webp 600w, /products/build-monolith.webp 1400w" sizes="(max-width: 1023px) 1px, 50vw" type="image/webp" />
        <img src="/products/build-monolith.webp" alt="Сборка PC STORE" width="1400" height="1050" class="h-full w-full object-cover opacity-80" loading="lazy" decoding="async" />
      </picture>
      <div class="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-transparent" />
      <div class="absolute inset-x-8 bottom-8 text-paper">
        <p class="mt-4 font-display text-3xl uppercase leading-[0.95] tracking-[-0.05em]">Точность<br />в каждой детали.</p>
      </div>
    </aside>
  </div>
</template>
