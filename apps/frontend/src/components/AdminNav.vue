<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'
const route = useRoute()
const links = [
  { to: '/admin', label: 'Обзор' }, { to: '/admin/products', label: 'Товары' },
  { to: '/admin/orders', label: 'Заказы' }, { to: '/admin/users', label: 'Пользователи' },
]
function isActive(to: string): boolean { return to === '/admin' ? route.path === '/admin' : route.path === to || route.path.startsWith(`${to}/`) }
</script>

<template>
  <nav class="flex flex-wrap gap-x-7 gap-y-3 border-b border-line pb-3" aria-label="Разделы админки">
    <RouterLink v-for="link in links" :key="link.to" :to="link.to" class="inline-flex min-h-11 min-w-11 items-center justify-center border-b pb-1 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors" :class="isActive(link.to) ? 'border-copper text-copper' : 'border-transparent text-steel hover:text-ink'">{{ link.label }}</RouterLink>
  </nav>
</template>
