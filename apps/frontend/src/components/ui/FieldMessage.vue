<script setup lang="ts">
withDefaults(defineProps<{ message?: string | null; hint?: string }>(), {
  message: null,
  hint: '',
})
</script>

<template>
  <span class="field-message" :class="{ 'field-message--error': message }" aria-live="polite">
    {{ message || hint || '\u200B' }}
  </span>
</template>
