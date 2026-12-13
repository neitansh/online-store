<script setup lang="ts">
defineOptions({ name: 'ForbiddenView' })

import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="flex flex-col items-center gap-4 py-16 text-center">
    <p class="text-sm font-semibold tracking-wide text-rose-600 uppercase">Ошибка 403</p>
    <h1 class="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Доступ запрещён</h1>
    <p class="max-w-md text-slate-600">
      Для этого раздела нужны права администратора. Если вы считаете, что это ошибка, обратитесь к
      администратору магазина.
    </p>
    <div class="flex gap-2">
      <RouterLink
        to="/"
        class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
      >
        На главную
      </RouterLink>
      <RouterLink
        to="/account"
        class="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
      >
        В аккаунт
      </RouterLink>
    </div>
  </section>
</template>
