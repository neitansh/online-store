import { z } from 'zod'

import { uuidSchema } from './common.ts'

export const cartAddSchema = z.strictObject({
  productId: uuidSchema,
  quantity: z.number().int().min(1).max(99).default(1),
})

export const cartUpdateSchema = z.strictObject({
  quantity: z.number().int().min(1).max(99),
})

export type CartAddBody = z.infer<typeof cartAddSchema>
export type CartUpdateBody = z.infer<typeof cartUpdateSchema>
