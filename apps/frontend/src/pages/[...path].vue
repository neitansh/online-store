<script setup lang="ts">
defineOptions({ name: 'NotFoundView' })

import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="flex flex-col items-center gap-4 py-16 text-center">
    <p class="text-sm font-semibold tracking-wide text-indigo-600 uppercase">Ошибка 404</p>
    <h1 class="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
      Страница не найдена
    </h1>
    <p class="max-w-md text-slate-600">
      Такого адреса в магазине нет. Проверьте ссылку или вернитесь на главную.
    </p>
    <RouterLink
      to="/"
      class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus-visible:outline-indigo-600"
    >
      На главную
    </RouterLink>
  </section>
</template>
