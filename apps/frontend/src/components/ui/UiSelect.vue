<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'

type SelectOption = { value: string; label: string }

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: readonly SelectOption[]
    label?: string
    variant?: 'field' | 'minimal' | 'compact'
    disabled?: boolean
    placeholder?: string
  }>(),
  { variant: 'field', disabled: false, placeholder: 'Выберите значение', label: '' },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const id = `ui-select-${useId()}`
const trigger = ref<HTMLButtonElement | null>(null)
const list = ref<HTMLElement | null>(null)
const open = ref(false)
const activeIndex = ref(0)
const panelStyle = ref<Record<string, string>>({})

const selectedIndex = computed(() => props.options.findIndex((option) => option.value === props.modelValue))
const selectedLabel = computed(() => props.options.find((option) => option.value === props.modelValue)?.label ?? props.placeholder)
const rootClass = computed(() => (props.variant === 'field' ? 'relative block w-full' : 'relative inline-block max-w-full'))
const triggerClass = computed(() => {
  if (props.variant === 'minimal') {
    return 'flex min-h-11 w-full items-center justify-between gap-2 border-b border-ink/30 py-2 text-left text-[10px] uppercase tracking-[0.12em] text-ink transition-colors hover:border-ink disabled:cursor-not-allowed lg:min-h-0'
  }
  if (props.variant === 'compact') {
    return 'flex min-h-11 w-full items-center justify-between gap-2 border border-line bg-paper px-2.5 py-2 text-left text-sm text-ink transition-colors hover:border-ink disabled:cursor-not-allowed lg:min-h-0 sm:py-1.5'
  }
  return 'flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-line bg-transparent px-4 py-3 text-left text-sm text-ink transition-colors hover:border-ink disabled:cursor-not-allowed'
})

function updatePosition(): void {
  if (!trigger.value || !list.value) return
  const rect = trigger.value.getBoundingClientRect()
  const margin = 8
  const gap = 6
  const width = Math.min(Math.max(rect.width, 200), window.innerWidth - margin * 2)
  const left = Math.min(Math.max(margin, rect.right - width), window.innerWidth - width - margin)
  const height = list.value.offsetHeight
  const openUp = rect.bottom + gap + height > window.innerHeight - margin && rect.top > height + gap + margin
  panelStyle.value = {
    left: `${left}px`,
    top: openUp ? `${rect.top - height - gap}px` : `${rect.bottom + gap}px`,
    width: `${width}px`,
  }
}

function optionElements(): HTMLElement[] {
  return Array.from(list.value?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
}

function focusActive(): void {
  optionElements()[activeIndex.value]?.focus()
}

async function openMenu(edge: 'selected' | 'first' | 'last' = 'selected'): Promise<void> {
  if (props.disabled || props.options.length === 0) return
  open.value = true
  activeIndex.value = edge === 'first' ? 0 : edge === 'last' ? props.options.length - 1 : Math.max(0, selectedIndex.value)
  await nextTick()
  updatePosition()
  focusActive()
}

async function closeMenu(focusTrigger = true): Promise<void> {
  if (!open.value) return
  open.value = false
  if (focusTrigger) {
    await nextTick()
    trigger.value?.focus()
  }
}

function toggleMenu(): void {
  if (open.value) void closeMenu()
  else void openMenu()
}

function selectOption(index: number): void {
  const option = props.options[index]
  if (!option) return
  emit('update:modelValue', option.value)
  void closeMenu()
}

function moveActive(delta: number): void {
  activeIndex.value = Math.min(props.options.length - 1, Math.max(0, activeIndex.value + delta))
  focusActive()
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (open.value) moveActive(1)
    else void openMenu()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (open.value) moveActive(-1)
    else void openMenu('last')
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    toggleMenu()
  } else if (event.key === 'Escape') {
    void closeMenu()
  }
}

function onListKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    moveActive(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    moveActive(-1)
  } else if (event.key === 'Home') {
    event.preventDefault()
    activeIndex.value = 0
    focusActive()
  } else if (event.key === 'End') {
    event.preventDefault()
    activeIndex.value = props.options.length - 1
    focusActive()
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    selectOption(activeIndex.value)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    void closeMenu()
  } else if (event.key === 'Tab') {
    void closeMenu(false)
  }
}

function onPointerDown(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target as Node
  if (!trigger.value?.contains(target) && !list.value?.contains(target)) void closeMenu(false)
}

watch(
  () => props.modelValue,
  () => {
    if (open.value) activeIndex.value = Math.max(0, selectedIndex.value)
  },
)

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', updatePosition, true)
})
</script>

<template>
  <div :class="rootClass">
    <button
      :id="`${id}-trigger`"
      ref="trigger"
      type="button"
      :class="triggerClass"
      :disabled="props.disabled"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="`${id}-listbox`"
      :aria-label="props.label || undefined"
      @click="toggleMenu"
      @keydown="onTriggerKeydown"
    >
      <span class="truncate">{{ selectedLabel }}</span>
      <ChevronDown :size="props.variant === 'compact' ? 14 : 15" :stroke-width="1.7" :class="['shrink-0 transition-transform', open ? 'rotate-180' : '']" aria-hidden="true" />
    </button>

    <Teleport to="body">
      <Transition name="ui-select">
        <div
          v-if="open"
          :id="`${id}-listbox`"
          ref="list"
          role="listbox"
          :aria-label="props.label || undefined"
          class="fixed z-[70] max-h-72 overflow-y-auto rounded-xl border border-line bg-paper p-1.5 shadow-[0_18px_50px_rgba(17,19,16,0.14)]"
          :style="panelStyle"
          @keydown="onListKeydown"
        >
        <button
          v-for="(option, index) in props.options"
          :key="option.value"
          type="button"
          role="option"
          tabindex="-1"
          :aria-selected="option.value === props.modelValue"
          class="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors"
          :class="option.value === props.modelValue ? 'bg-ink text-paper' : 'text-ink hover:bg-paper-deep'"
          @click="selectOption(index)"
        >
          <span class="truncate">{{ option.label }}</span>
          <Check v-if="option.value === props.modelValue" :size="14" :stroke-width="1.8" class="shrink-0" aria-hidden="true" />
        </button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.ui-select-enter-active,
.ui-select-leave-active {
  transition: opacity 140ms ease, transform 140ms ease;
}
.ui-select-enter-from,
.ui-select-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}
@media (prefers-reduced-motion: reduce) {
  .ui-select-enter-active,
  .ui-select-leave-active {
    transition-duration: 1ms;
  }
  .ui-select-enter-from,
  .ui-select-leave-to {
    transform: none;
  }
}
</style>
