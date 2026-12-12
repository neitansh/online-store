<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="flex min-h-screen flex-col bg-slate-50">
    <header class="border-b border-slate-200 bg-white">
      <div
        class="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6"
      >
        <RouterLink to="/" class="flex items-center gap-2 text-slate-900">
          <span
            class="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-sm font-bold text-white"
            aria-hidden="true"
          >
            OS
          </span>
          <span class="text-base font-semibold">Online Store</span>
        </RouterLink>
        <nav class="text-sm text-slate-600">
          <RouterLink
            to="/"
            class="rounded-md px-2 py-1 transition hover:bg-slate-100 hover:text-slate-900"
            active-class="text-indigo-700"
          >
            Каталог
          </RouterLink>
        </nav>
      </div>
    </header>

    <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <RouterView />
    </main>

    <footer class="border-t border-slate-200 bg-white">
      <div class="mx-auto w-full max-w-6xl px-4 py-4 text-xs text-slate-500 sm:px-6">
        Online Store · демонстрационный фронтенд
      </div>
    </footer>
  </div>
</template>
