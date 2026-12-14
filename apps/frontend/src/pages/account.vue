<script setup lang="ts">
defineOptions({ name: 'AccountView' })

import { storeToRefs } from 'pinia'
import { LogOut } from 'lucide-vue-next'
import { RouterLink, useRouter } from 'vue-router'

import { formatDateTime } from '@/lib/date'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { user, isAdmin, loading } = storeToRefs(auth)
const roleLabel = (role: string): string => (role === 'ADMIN' ? 'Администратор' : 'Покупатель')

async function handleLogout(): Promise<void> {
  await auth.logout()
  await router.push('/')
}
</script>

<template>
  <div class="shell py-10 sm:py-16">
    <header class="border-b border-ink/15 pb-6"><h1 class="display mt-3 text-[clamp(2.25rem,7vw,7rem)]">Аккаунт.</h1></header>
    <div v-if="user" class="mt-8 grid gap-10 lg:grid-cols-12 lg:gap-16">
      <section class="lg:col-span-7">
        <dl class="grid gap-px border border-line bg-line sm:grid-cols-2">
          <div class="bg-paper p-5"><dt class="eyebrow">Email</dt><dd class="select-text mt-2 break-all text-sm">{{ user.email }}</dd></div>
          <div class="bg-paper p-5"><dt class="eyebrow">Роль</dt><dd class="mt-2 text-sm">{{ roleLabel(user.role) }}</dd></div>
          <div class="bg-paper p-5"><dt class="eyebrow">Создан</dt><dd class="mt-2 text-sm">{{ formatDateTime(user.createdAt) }}</dd></div>
          <div class="bg-paper p-5"><dt class="eyebrow">ID</dt><dd class="mt-2 font-mono text-xs break-all text-steel">{{ user.id }}</dd></div>
        </dl>
        <div class="mt-8 flex flex-wrap gap-3">
          <RouterLink to="/orders" class="btn-primary">Мои заказы ↗</RouterLink>
          <RouterLink v-if="isAdmin" to="/admin" class="btn-secondary">Админ-панель</RouterLink>
        </div>
        <div class="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
          <div>
            <p class="eyebrow">Сеанс</p>
            <p class="mt-1 text-xs text-steel">Выйти из аккаунта на этом устройстве.</p>
          </div>
          <button
            type="button"
            class="group inline-flex min-h-11 items-center gap-2 border border-line px-4 py-2.5 text-[10px] uppercase tracking-[0.14em] text-steel transition-colors hover:border-error/55 hover:text-error disabled:cursor-not-allowed"
            :disabled="loading"
            @click="handleLogout"
          >
            <LogOut :size="15" :stroke-width="1.6" class="transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
            {{ loading ? 'Выходим…' : 'Выйти из аккаунта' }}
          </button>
        </div>
      </section>
      <aside class="relative hidden min-h-[420px] overflow-hidden rounded-2xl bg-ink lg:col-span-5 lg:block">
        <img src="/products/build-monolith.webp" alt="Сборка PC STORE" class="h-full w-full object-cover opacity-80" />
        <div class="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-transparent" />
        <div class="absolute inset-x-6 bottom-6 text-paper"><p class="mt-3 font-display text-2xl uppercase leading-[0.95] tracking-[-0.04em]">Инструменты<br />остаются с вами.</p></div>
      </aside>
    </div>
  </div>
</template>
