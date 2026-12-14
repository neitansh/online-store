<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

withDefaults(defineProps<{ mobile?: boolean }>(), { mobile: false })
</script>

<template>
  <RouterLink
    to="/admin"
    :class="mobile ? 'mobile-nav-link group' : 'transition-colors hover:text-copper'"
  >
    <span>Админка</span>
    <ArrowUpRight
      v-if="mobile"
      :size="18"
      :stroke-width="1.5"
      class="mobile-nav-arrow"
      aria-hidden="true"
    />
  </RouterLink>
</template>
