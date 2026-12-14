<script setup lang="ts">
import { ORDER_STATUS_LABELS } from '@/lib/order-status'
import type { OrderStatus } from '@/types/api'
defineProps<{ status: OrderStatus }>()
const styles: Record<OrderStatus, string> = {
  PENDING: 'border-warning/35 text-warning',
  PAID: 'border-copper/40 text-copper',
  SHIPPED: 'border-ink/30 text-ink',
  DELIVERED: 'border-success/35 text-success',
  CANCELLED: 'border-steel/30 text-steel',
}
</script>

<template>
  <span class="inline-flex border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em]" :class="styles[status]">{{ ORDER_STATUS_LABELS[status] }}</span>
</template>
