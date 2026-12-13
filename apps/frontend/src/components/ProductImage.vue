<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    src: string | null | undefined
    alt: string
    eager?: boolean
    priority?: boolean
    sizes?: string
  }>(),
  { eager: false, priority: false, sizes: '100vw' },
)

const failed = ref(false)
watch(() => props.src, () => { failed.value = false })
const showImage = computed(() => typeof props.src === 'string' && props.src.length > 0 && !failed.value)
const webpSrc = computed(() => {
  const src = props.src
  return src && /^\/products\/.+\.jpe?g$/i.test(src) ? src.replace(/\.jpe?g$/i, '.webp') : null
})
const webpSrcset = computed(() => {
  if (!webpSrc.value) return null
  return `${webpSrc.value.replace(/\.webp$/, '')}-400.webp 400w, ${webpSrc.value} 800w`
})
</script>

<template>
  <div class="relative flex h-full w-full items-center justify-center overflow-hidden bg-paper-deep">
    <picture v-if="showImage" class="contents">
      <source v-if="webpSrcset" :srcset="webpSrcset" :sizes="props.sizes" type="image/webp" />
      <img
        :src="props.src ?? undefined"
        :alt="props.alt"
        class="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        :loading="props.eager ? 'eager' : 'lazy'"
        :fetchpriority="props.priority ? 'high' : 'auto'"
        decoding="async"
        @error="failed = true"
      />
    </picture>
    <div v-else class="flex h-full w-full flex-col items-center justify-center gap-2 p-5 text-center">
      <span class="font-mono text-[9px] tracking-[0.2em] text-steel">PC STORE</span>
      <span class="max-w-36 text-xs leading-5 text-steel">{{ props.alt }}</span>
    </div>
  </div>
</template>
