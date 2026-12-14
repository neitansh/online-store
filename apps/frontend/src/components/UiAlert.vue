<script setup lang="ts">
defineProps<{ title: string; message: string; code?: string | null; requestId?: string | null }>()
</script>

<template>
  <section class="ui-alert rounded-r-xl border-l-2 border-error bg-paper-deep/60 px-5 py-4" role="alert">
    <p class="font-mono text-[10px] uppercase tracking-[0.18em] text-error">{{ code ?? 'ERROR' }}</p>
    <h2 class="mt-2 text-base font-medium">{{ title }}</h2>
    <p class="mt-1 text-sm leading-6 text-steel">{{ message }}</p>
    <p v-if="requestId" class="select-text mt-2 break-all font-mono text-[10px] text-steel/75">request / {{ requestId }}</p>
    <div v-if="$slots.default" class="mt-3"><slot /></div>
  </section>
</template>
