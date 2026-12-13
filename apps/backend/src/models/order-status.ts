import type { OrderStatus } from '../generated/prisma/enums.ts'

/** Явная модель переходов; произвольная смена статуса запрещена. */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to)
}

export function canCancel(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'PAID'
}
