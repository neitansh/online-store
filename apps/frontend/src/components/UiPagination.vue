<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ page: number; totalPages: number; disabled?: boolean }>()
const emit = defineEmits<{ change: [page: number] }>()

const pageItems = computed<Array<number | 'ellipsis'>>(() => {
  const total = Math.max(1, props.totalPages)
  const current = Math.min(Math.max(1, props.page), total)

  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  if (current <= 3) return [1, 2, 3, 4, 'ellipsis', total]
  if (current >= total - 2) return [1, 'ellipsis', total - 3, total - 2, total - 1, total]
  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total]
})

function go(page: number): void {
  if (props.disabled || page < 1 || page > props.totalPages || page === props.page) return
  emit('change', page)
}
</script>

<template>
  <nav class="flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between" aria-label="Постраничная навигация">
    <p class="order-2 font-mono text-[10px] uppercase tracking-[0.16em] text-steel sm:order-1">Страница {{ page }} из {{ totalPages }}</p>
    <div class="order-1 flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5 sm:order-2 sm:gap-2">
      <button type="button" class="grid h-11 w-11 shrink-0 place-items-center border border-line transition-colors hover:border-ink disabled:pointer-events-none disabled:opacity-30" :disabled="disabled || page <= 1" aria-label="Предыдущая страница" @click="go(page - 1)">←</button>
      <template v-for="(item, index) in pageItems" :key="`${item}-${index}`">
        <span v-if="item === 'ellipsis'" class="grid h-11 min-w-6 shrink-0 place-items-center font-mono text-[11px] text-steel/75" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          class="grid h-11 min-w-11 shrink-0 place-items-center border px-2 font-mono text-[11px] tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-30"
          :class="item === page ? 'border-ink bg-ink text-paper' : 'border-line hover:border-ink'"
          :disabled="disabled"
          :aria-label="`Страница ${item}`"
          :aria-current="item === page ? 'page' : undefined"
          @click="go(item)"
        >{{ item }}</button>
      </template>
      <button type="button" class="grid h-11 w-11 shrink-0 place-items-center border border-line transition-colors hover:border-ink disabled:pointer-events-none disabled:opacity-30" :disabled="disabled || page >= totalPages" aria-label="Следующая страница" @click="go(page + 1)">→</button>
    </div>
  </nav>
</template>
