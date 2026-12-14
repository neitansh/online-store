<script setup lang="ts">
defineOptions({ name: 'ForbiddenView' })

import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="shell flex min-h-[60svh] flex-col items-center justify-center gap-5 py-20 text-center">
    <p class="eyebrow text-error">Ошибка 403</p>
    <h1 class="display max-w-3xl text-[clamp(2rem,5vw,4rem)]">Доступ запрещён</h1>
    <p class="max-w-md text-sm leading-6 text-steel">
      Для этого раздела нужны права администратора. Если вы считаете, что это ошибка, обратитесь к
      администратору магазина.
    </p>
    <div class="mt-2 flex flex-wrap justify-center gap-3">
      <RouterLink to="/" class="btn-primary">На главную</RouterLink>
      <RouterLink to="/account" class="btn-secondary">В аккаунт</RouterLink>
    </div>
  </section>
</template>
