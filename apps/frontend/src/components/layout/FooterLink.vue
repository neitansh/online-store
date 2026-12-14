<script setup lang="ts">
import { useRouter } from 'vue-router'

const props = defineProps<{ to: string }>()
const router = useRouter()

function navigate(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void router.push(props.to)
}
</script>

<template>
  <a :href="to" class="inline-flex min-h-11 items-center lg:inline lg:min-h-0" @click="navigate"><slot /></a>
</template>
