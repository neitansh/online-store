<script setup lang="ts">
import { RouterLink } from 'vue-router'

withDefaults(defineProps<{ mobile?: boolean }>(), { mobile: false })
</script>

<template>
  <RouterLink to="/admin" :class="mobile ? '' : 'transition-colors hover:text-copper'">Админка</RouterLink>
</template>
