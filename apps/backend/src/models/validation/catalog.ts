import { z } from 'zod'

import { PRODUCT_CATEGORIES } from '../catalog.ts'
import { moneySchema, moneyToCents, paginationShape } from './common.ts'

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc', 'name'] as const

/**
 * Фильтры каталога приходят строками. Boolean разбирается только из явных
 * "true"/"false", числа — только из полного десятичного формата.
 */
export const productListQuerySchema = z
  .strictObject({
    ...paginationShape,
    q: z.string().trim().min(1, 'Поисковый запрос не может быть пустым').max(255).optional(),
    sort: z.enum(PRODUCT_SORTS).default('newest'),
    category: z.enum(PRODUCT_CATEGORIES).optional(),
    brand: z.string().trim().min(1, 'Бренд не может быть пустым').max(80).optional(),
    minPrice: moneySchema.optional(),
    maxPrice: moneySchema.optional(),
    inStock: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  })
  .refine(
    (value) =>
      value.minPrice === undefined ||
      value.maxPrice === undefined ||
      moneyToCents(value.minPrice) <= moneyToCents(value.maxPrice),
    { message: 'minPrice не может быть больше maxPrice', path: ['maxPrice'] },
  )

export type ProductListQuery = z.infer<typeof productListQuerySchema>
