<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { ArrowUpRight, LogOut, Menu, Search, ShoppingBag, X } from 'lucide-vue-next'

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
const menuRendered = ref(false)
const mobileMenu = ref<HTMLElement | null>(null)
const mobileMenuButton = ref<HTMLButtonElement | null>(null)
const AdminNavLink = defineAsyncComponent(() => import('@/components/layout/AdminNavLink.vue'))
let desktopQuery: MediaQueryList | null = null

const cartLabel = computed(() => (count.value > 0 ? `Корзина, товаров: ${count.value}` : 'Корзина'))

function closeMenu(): void {
  menuOpen.value = false
}

function onMenuBeforeEnter(): void {
  menuRendered.value = true
}

function onMenuAfterLeave(): void {
  menuRendered.value = false
}

function onDesktopChange(event: MediaQueryListEvent): void {
  if (!event.matches) return
  closeMenu()
  menuRendered.value = false
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeMenu()
}

function onOutsideInteraction(event: Event): void {
  if (!menuOpen.value) return

  const target = event.target
  if (!(target instanceof Node)) return

  if (mobileMenu.value?.contains(target) || mobileMenuButton.value?.contains(target)) return

  closeMenu()
}

watch(
  () => route.fullPath,
  () => closeMenu(),
)

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onOutsideInteraction, true)
  document.addEventListener('click', onOutsideInteraction, true)
  desktopQuery = window.matchMedia('(min-width: 64rem)')
  desktopQuery.addEventListener('change', onDesktopChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onOutsideInteraction, true)
  document.removeEventListener('click', onOutsideInteraction, true)
  desktopQuery?.removeEventListener('change', onDesktopChange)
})

async function logout(): Promise<void> {
  await auth.logout()
  closeMenu()
  if (route.path !== '/') await router.push('/')
}
</script>

<template>
  <header class="fixed inset-x-0 top-0 z-40">
    <div class="shell">
      <div class="relative -mx-2 sm:-mx-3 lg:-mx-4">
        <div
          class="relative z-20 flex h-[var(--header-height)] items-center justify-between gap-5 px-2 sm:px-3 lg:px-4"
        >
          <RouterLink
            to="/"
            class="group flex items-baseline gap-3"
            aria-label="PC STORE — на главную"
          >
            <span class="font-display text-[16px] font-semibold tracking-[-0.06em] sm:text-[18px]"
              >PC STORE</span
            >
          </RouterLink>

          <nav
            class="hidden items-center gap-7 text-[11px] uppercase tracking-[0.14em] lg:flex"
            aria-label="Основная навигация"
          >
            <RouterLink to="/products?category=PREBUILT" class="transition-colors hover:text-copper"
              >Сборки</RouterLink
            >
            <RouterLink to="/products" class="transition-colors hover:text-copper"
              >Комплектующие</RouterLink
            >
            <RouterLink to="/" class="transition-colors hover:text-copper">О нас</RouterLink>
            <AdminNavLink v-if="isAdmin" />
          </nav>

          <div class="flex items-center gap-2 sm:gap-4">
            <RouterLink
              :to="{ path: '/products', query: { focus: 'search' } }"
              class="grid h-10 w-10 place-items-center text-ink transition-colors hover:text-copper"
              aria-label="Найти товар в каталоге"
              title="Поиск"
            >
              <Search :size="19" :stroke-width="1.6" aria-hidden="true" />
            </RouterLink>
            <RouterLink
              v-if="isAuthenticated"
              to="/account"
              class="hidden max-w-36 truncate text-[11px] uppercase tracking-[0.12em] text-steel transition-colors hover:text-ink md:inline"
              :title="user?.email"
            >
              {{ user?.email }}
            </RouterLink>
            <RouterLink
              v-else
              to="/auth/login"
              class="hidden text-[11px] uppercase tracking-[0.14em] text-steel transition-colors hover:text-ink sm:inline"
              >Войти</RouterLink
            >
            <RouterLink
              :to="isAuthenticated ? '/cart' : '/auth/login?redirect=/cart'"
              class="relative grid h-10 w-10 place-items-center text-ink transition-colors hover:text-copper"
              :aria-label="cartLabel"
              title="Корзина"
            >
              <ShoppingBag :size="20" :stroke-width="1.6" aria-hidden="true" />
              <span
                v-if="count > 0"
                class="absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-copper px-1 font-mono text-[9px] leading-none text-paper"
                ><AnimatedNumber :value="count" :format="formatQuantity" aria-hidden="true"
              /></span>
            </RouterLink>
            <button
              ref="mobileMenuButton"
              type="button"
              class="grid h-10 w-10 place-items-center lg:hidden"
              :aria-expanded="menuOpen"
              aria-controls="mobile-nav"
              :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'"
              @click="menuOpen = !menuOpen"
            >
              <X v-if="menuOpen" :size="21" :stroke-width="1.6" aria-hidden="true" />
              <Menu v-else :size="21" :stroke-width="1.6" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          class="header-glass pointer-events-none absolute inset-0 z-10"
          :class="
            menuRendered
              ? 'rounded-b-none'
              : 'rounded-b-2xl shadow-[inset_0_-1px_0_rgba(17,19,16,0.1),0_10px_30px_rgba(17,19,16,0.06)]'
          "
          aria-hidden="true"
        />

        <Transition
          name="mobile-menu"
          @before-enter="onMenuBeforeEnter"
          @after-leave="onMenuAfterLeave"
        >
          <div
            v-if="menuOpen"
            id="mobile-nav"
            ref="mobileMenu"
            :inert="!menuOpen"
            class="header-glass absolute inset-x-0 top-full z-0 max-h-[calc(100dvh_-_var(--header-height)_-_0.75rem)] overflow-y-auto rounded-b-2xl border-b border-ink/10 px-2 pb-4 pt-2 shadow-[0_18px_40px_rgba(17,19,16,0.1)] sm:px-3 lg:hidden"
          >
            <nav class="flex flex-col" aria-label="Мобильная навигация" @click="closeMenu">
              <RouterLink to="/products?category=PREBUILT" class="mobile-nav-link group">
                <span>Сборки</span>
                <ArrowUpRight
                  :size="18"
                  :stroke-width="1.5"
                  class="mobile-nav-arrow"
                  aria-hidden="true"
                />
              </RouterLink>
              <RouterLink to="/products" class="mobile-nav-link group">
                <span>Комплектующие</span>
                <ArrowUpRight
                  :size="18"
                  :stroke-width="1.5"
                  class="mobile-nav-arrow"
                  aria-hidden="true"
                />
              </RouterLink>
              <RouterLink to="/" class="mobile-nav-link group">
                <span>О нас</span>
                <ArrowUpRight
                  :size="18"
                  :stroke-width="1.5"
                  class="mobile-nav-arrow"
                  aria-hidden="true"
                />
              </RouterLink>
              <AdminNavLink v-if="isAdmin" mobile />
              <RouterLink v-if="isAuthenticated" to="/account" class="mobile-nav-link group">
                <span>Аккаунт</span>
                <ArrowUpRight
                  :size="18"
                  :stroke-width="1.5"
                  class="mobile-nav-arrow"
                  aria-hidden="true"
                />
              </RouterLink>
            </nav>

            <div class="mt-2 border-t border-line pb-1 pt-2">
              <button
                v-if="isAuthenticated"
                type="button"
                class="mobile-nav-action group -mx-2 px-2 text-error hover:bg-error/[0.04] hover:text-error/80 disabled:cursor-not-allowed disabled:opacity-45"
                :disabled="loading"
                @click="logout"
              >
                <span class="inline-flex items-center gap-2">
                  <LogOut
                    :size="15"
                    :stroke-width="1.6"
                    class="transition-transform group-hover:-translate-x-0.5"
                    aria-hidden="true"
                  />
                  {{ loading ? 'Выходим…' : 'Выйти' }}
                </span>
              </button>
              <RouterLink v-else to="/auth/login" class="mobile-nav-link group" @click="closeMenu">
                <span>Войти</span>
                <ArrowUpRight
                  :size="18"
                  :stroke-width="1.5"
                  class="mobile-nav-arrow"
                  aria-hidden="true"
                />
              </RouterLink>
            </div>
          </div>
        </Transition>
      </div>
    </div>
  </header>
</template>
