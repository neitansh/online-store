<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <section class="flex flex-col items-start gap-3 rounded-2xl border border-line px-6 py-14 sm:px-10">
    <h2 class="font-display text-2xl uppercase tracking-[-0.04em]">{{ title }}</h2>
    <p v-if="description" class="max-w-md text-sm leading-6 text-steel">{{ description }}</p>
    <div v-if="$slots.default" class="mt-2"><slot /></div>
  </section>
</template>
