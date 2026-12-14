<script setup lang="ts">
defineOptions({ name: 'NotFoundView' })

import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="shell flex min-h-[60svh] flex-col items-center justify-center gap-5 py-20 text-center">
    <p class="eyebrow text-copper">Ошибка 404</p>
    <h1 class="display max-w-3xl text-[clamp(2rem,5vw,4rem)]">Страница не найдена</h1>
    <p class="max-w-md text-sm leading-6 text-steel">
      Такого адреса в магазине нет. Проверьте ссылку или вернитесь на главную.
    </p>
    <RouterLink to="/" class="btn-primary">На главную</RouterLink>
  </section>
</template>
