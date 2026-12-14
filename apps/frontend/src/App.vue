<script setup lang="ts">
import { computed, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'

import SiteFooter from '@/components/layout/SiteFooter.vue'
import SiteHeader from '@/components/layout/SiteHeader.vue'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'

const auth = useAuthStore()
const cart = useCartStore()
const { isAuthenticated } = storeToRefs(auth)
const route = useRoute()
const pageKey = computed(() => (route.path.startsWith('/products/') ? route.fullPath : route.path))

watch(
  isAuthenticated,
  (authenticated) => {
    if (authenticated) void cart.load()
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex min-h-svh flex-col bg-paper pt-[var(--header-height)]">
    <SiteHeader />
    <main class="min-h-[calc(100svh-var(--header-height))] flex-1">
      <RouterView v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="pageKey" />
        </Transition>
      </RouterView>
    </main>
    <SiteFooter v-once />
  </div>
</template>
