<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    value: string | number
    format?: (value: string | number) => string
    duration?: number
  }>(),
  {
    duration: 420,
    format: (value: string | number) => String(value),
  },
)

const finalText = computed(() => props.format(props.value))
const numericValue = ref(toNumber(props.value))
const display = ref(finalText.value)
let frame: number | null = null

function toNumber(value: string | number): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const parsed = Number(value.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

function cancelAnimation(): void {
  if (frame !== null) {
    window.cancelAnimationFrame(frame)
    frame = null
  }
}

function snapToFinal(): void {
  cancelAnimation()
  numericValue.value = toNumber(props.value)
  display.value = finalText.value
}

watch(
  () => props.value,
  (next) => {
    const to = toNumber(next)
    const from = numericValue.value
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (from === null || to === null || from === to || reduceMotion) {
      snapToFinal()
      return
    }

    cancelAnimation()
    const startedAt = window.performance.now()

    const tick = (now: number): void => {
      const progress = Math.min(1, (now - startedAt) / props.duration)
      const eased = 1 - (1 - progress) ** 3
      const current = from + (to - from) * eased
      numericValue.value = current
      display.value = props.format(current)

      if (progress < 1) {
        frame = window.requestAnimationFrame(tick)
        return
      }

      frame = null
      numericValue.value = to
      display.value = finalText.value
    }

    frame = window.requestAnimationFrame(tick)
  },
)

onBeforeUnmount(cancelAnimation)
</script>

<template>
  <span class="animated-number">
    <span aria-hidden="true">{{ display }}</span>
    <span class="sr-only">{{ finalText }}</span>
  </span>
</template>
