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
  return src && /^\/products\/.+\.webp$/i.test(src) ? src : null
})
const webpSrcset = computed(() => {
  const src = webpSrc.value
  return src ? `${src.replace(/\.webp$/, '')}-400.webp 400w, ${src} 800w` : null
})
</script>

<template>
  <div class="relative flex h-full w-full items-center justify-center overflow-hidden bg-paper-deep">
    <img
      v-if="showImage"
      :src="props.src ?? undefined"
      :srcset="webpSrcset ?? undefined"
      :sizes="webpSrcset ? props.sizes : undefined"
      :alt="props.alt"
      class="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
      :loading="props.eager ? 'eager' : 'lazy'"
      :fetchpriority="props.priority ? 'high' : 'auto'"
      decoding="async"
      @error="failed = true"
    />
    <div v-else class="flex h-full w-full flex-col items-center justify-center gap-2 p-5 text-center">
      <span class="font-mono text-[10px] tracking-[0.2em] text-steel">PC STORE</span>
      <span class="max-w-36 text-xs leading-5 text-steel">{{ props.alt }}</span>
    </div>
  </div>
</template>
