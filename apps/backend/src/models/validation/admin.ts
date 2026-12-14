import { z } from 'zod'

import { PRODUCT_CATEGORIES } from '../catalog.ts'
import { PRODUCT_SORTS } from './catalog.ts'
import { moneySchema, paginationShape } from './common.ts'

/**
 * Корне-относительный путь: начинается ровно с одного `/`.
 * `//host/path` — protocol-relative URL (уводит на чужой origin).
 */
const ROOT_RELATIVE_PATH = /^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@%/?#]*$/

/**
 * Источник изображения: абсолютный `http(s)://host/…` либо путь `/…`
 * этого же origin. `javascript:`/`data:`, `//host` и credentials отклоняются.
 */
const imageUrl = z
  .string()
  .trim()
  .min(1, 'URL изображения не может быть пустым')
  .max(2048)
  .superRefine((value, ctx) => {
    if (value.startsWith('/')) {
      if (!ROOT_RELATIVE_PATH.test(value)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Некорректный путь изображения: ожидается «/путь/файл.ext»',
        })
      }

      return
    }

    let parsed: URL

    try {
      parsed = new URL(value)
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Ожидается абсолютный http(s) URL или путь, начинающийся с «/»',
      })
      return
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      ctx.addIssue({ code: 'custom', message: 'Допустимы только схемы http и https' })
      return
    }

    if (!parsed.hostname) {
      ctx.addIssue({ code: 'custom', message: 'URL изображения должен содержать хост' })
      return
    }

    if (parsed.username || parsed.password) {
      ctx.addIssue({ code: 'custom', message: 'URL изображения не может содержать credentials' })
    }
  })

const productWritableFields = {
  name: z.string().trim().min(1, 'Название обязательно').max(255),
  description: z.string().trim().max(5000).nullable().optional(),
  price: moneySchema,
  imageUrl: imageUrl.nullable().optional(),
  stock: z.number().int().min(0).max(1_000_000),
  isActive: z.boolean(),
  category: z.enum(PRODUCT_CATEGORIES),
  brand: z.string().trim().min(1).max(80).nullable().optional(),
  tagline: z.string().trim().min(1).max(180).nullable().optional(),
  isFeatured: z.boolean(),
} as const

export const adminProductCreateSchema = z.strictObject({
  ...productWritableFields,
  stock: productWritableFields.stock.default(0),
  isActive: productWritableFields.isActive.default(true),
  category: productWritableFields.category.default('OTHER'),
  isFeatured: productWritableFields.isFeatured.default(false),
})

/** PATCH: все поля необязательны, но пустой объект отклоняется. */
export const adminProductUpdateSchema = z
  .strictObject(productWritableFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Нужно передать хотя бы одно поле для обновления',
  })

export const ADMIN_PRODUCT_STATUSES = ['all', 'active', 'inactive'] as const

export const adminProductListQuerySchema = z.strictObject({
  ...paginationShape,
  status: z.enum(ADMIN_PRODUCT_STATUSES).default('all'),
  q: z.string().trim().min(1, 'Поисковый запрос не может быть пустым').max(255).optional(),
  category: z.enum(PRODUCT_CATEGORIES).optional(),
  sort: z.enum(PRODUCT_SORTS).default('newest'),
})

export const adminUserListQuerySchema = z.strictObject({
  ...paginationShape,
  q: z.string().trim().min(1, 'Поисковый запрос не может быть пустым').max(255).optional(),
})

export const adminRoleSchema = z.strictObject({
  role: z.enum(['USER', 'ADMIN']),
})

export type AdminProductCreateBody = z.infer<typeof adminProductCreateSchema>
export type AdminProductUpdateBody = z.infer<typeof adminProductUpdateSchema>
export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>
export type AdminProductStatus = (typeof ADMIN_PRODUCT_STATUSES)[number]
export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>
export type AdminRoleBody = z.infer<typeof adminRoleSchema>
