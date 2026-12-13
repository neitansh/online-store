import { z } from 'zod'

import { paginationShape } from './common.ts'

export const ORDER_STATUSES = [
  'PENDING',
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
] as const

export const orderStatusSchema = z.strictObject({
  status: z.enum(ORDER_STATUSES),
})

export const orderListQuerySchema = z.strictObject({
  ...paginationShape,
  status: z.enum(ORDER_STATUSES).optional(),
})

export type OrderStatusBody = z.infer<typeof orderStatusSchema>
export type OrderListQuery = z.infer<typeof orderListQuerySchema>
