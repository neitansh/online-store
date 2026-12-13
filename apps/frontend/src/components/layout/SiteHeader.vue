<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { Menu, Search, ShoppingBag, X } from 'lucide-vue-next'

import AnimatedNumber from '@/components/ui/AnimatedNumber.vue'
import { formatQuantity } from '@/lib/money'

import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'

const auth = useAuthStore()
const cart = useCartStore()
const route = useRoute()
const router = useRouter()
const { isAuthenticated, isAdmin, user, loading } = storeToRefs(auth)
const { count } = storeToRefs(cart)
const menuOpen = ref(false)
const AdminNavLink = defineAsyncComponent(() => import('@/components/layout/AdminNavLink.vue'))

const cartLabel = computed(() =>
  count.value > 0 ? `Корзина, товаров: ${count.value}` : 'Корзина',
)

watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false
  },
)

async function logout(): Promise<void> {
  await auth.logout()
  if (route.path !== '/') await router.push('/')
}
</script>

<template>
  <header class="sticky top-0 z-40">
    <div class="shell">
      <div class="relative">
        <div class="pointer-events-none absolute inset-y-0 -inset-x-2 rounded-b-2xl border-b border-ink/10 bg-paper/90 shadow-[0_10px_30px_rgba(17,19,16,0.06)] backdrop-blur-xl sm:-inset-x-3 lg:-inset-x-4" aria-hidden="true" />
        <div class="relative z-10 flex h-[var(--header-height)] items-center justify-between gap-5">
          <RouterLink to="/" class="group flex items-baseline gap-3" aria-label="PC STORE — на главную">
            <span class="font-display text-[16px] font-semibold tracking-[-0.06em] sm:text-[18px]">PC STORE</span>
          </RouterLink>

          <nav class="hidden items-center gap-7 text-[11px] uppercase tracking-[0.14em] lg:flex" aria-label="Основная навигация">
            <RouterLink to="/products?category=PREBUILT" class="transition-colors hover:text-copper">Сборки</RouterLink>
            <RouterLink to="/products" class="transition-colors hover:text-copper">Комплектующие</RouterLink>
            <RouterLink to="/" class="transition-colors hover:text-copper">О нас</RouterLink>
            <AdminNavLink v-if="isAdmin" />
          </nav>

          <div class="flex items-center gap-2 sm:gap-4">
            <RouterLink :to="{ path: '/products', query: { focus: 'search' } }" class="grid h-10 w-10 place-items-center text-ink transition-colors hover:text-copper" aria-label="Найти товар в каталоге" title="Поиск">
              <Search :size="19" :stroke-width="1.6" aria-hidden="true" />
            </RouterLink>
            <RouterLink v-if="isAuthenticated" to="/account" class="hidden max-w-36 truncate text-[11px] uppercase tracking-[0.12em] text-steel transition-colors hover:text-ink md:inline" :title="user?.email">
              {{ user?.email }}
            </RouterLink>
            <RouterLink v-else to="/auth/login" class="hidden text-[11px] uppercase tracking-[0.14em] text-steel transition-colors hover:text-ink sm:inline">Войти</RouterLink>
            <RouterLink :to="isAuthenticated ? '/cart' : '/auth/login?redirect=/cart'" class="relative grid h-10 w-10 place-items-center text-ink transition-colors hover:text-copper" :aria-label="cartLabel" title="Корзина">
              <ShoppingBag :size="20" :stroke-width="1.6" aria-hidden="true" />
              <span v-if="count > 0" class="absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-copper px-1 font-mono text-[9px] leading-none text-paper"><AnimatedNumber :value="count" :format="formatQuantity" aria-hidden="true" /></span>
            </RouterLink>
            <button type="button" class="grid h-10 w-10 place-items-center lg:hidden" :aria-expanded="menuOpen" aria-controls="mobile-nav" :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'" @click="menuOpen = !menuOpen">
              <X v-if="menuOpen" :size="21" :stroke-width="1.6" aria-hidden="true" />
              <Menu v-else :size="21" :stroke-width="1.6" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div v-if="menuOpen" id="mobile-nav" class="relative z-10 rounded-b-2xl border-t border-line bg-paper px-5 py-6 lg:hidden">
          <nav class="flex flex-col gap-4 font-display text-2xl uppercase tracking-[-0.04em]" aria-label="Мобильная навигация">
            <RouterLink to="/products?category=PREBUILT">Сборки</RouterLink>
            <RouterLink to="/products">Комплектующие</RouterLink>
            <RouterLink to="/">О нас</RouterLink>
            <AdminNavLink v-if="isAdmin" mobile />
            <RouterLink v-if="isAuthenticated" to="/account">Аккаунт</RouterLink>
          </nav>
          <div class="mt-6 flex items-center gap-4 border-t border-line pt-4 text-xs text-steel">
            <RouterLink v-if="!isAuthenticated" to="/auth/login">Войти</RouterLink>
            <button v-if="isAuthenticated" type="button" :disabled="loading" @click="logout">Выйти</button>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>
