<script setup lang="ts">
import { ref } from 'vue'
import { Eye, EyeOff } from 'lucide-vue-next'

defineProps<{
  modelValue: string
  autocomplete: string
  invalid?: boolean
  minlength?: number
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const visible = ref(false)
</script>

<template>
  <div class="relative">
    <input
      :value="modelValue"
      :type="visible ? 'text' : 'password'"
      :autocomplete="autocomplete"
      :minlength="minlength"
      required
      class="min-h-11 w-full border-b border-ink/30 bg-transparent py-2 pr-11 text-lg text-ink focus:border-copper focus:outline-none"
      :aria-invalid="invalid"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <button
      type="button"
      class="absolute inset-y-0 right-0 grid w-11 place-items-center text-steel transition-colors hover:text-ink"
      :aria-label="visible ? 'Скрыть пароль' : 'Показать пароль'"
      :aria-pressed="visible"
      :title="visible ? 'Скрыть пароль' : 'Показать пароль'"
      @click="visible = !visible"
    >
      <EyeOff v-if="visible" :size="18" :stroke-width="1.6" aria-hidden="true" />
      <Eye v-else :size="18" :stroke-width="1.6" aria-hidden="true" />
    </button>
  </div>
</template>
