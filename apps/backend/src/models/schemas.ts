import { z } from 'zod'

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Некорректный email')
  .max(255, 'Email слишком длинный')
  .email('Некорректный email')

export const passwordSchema = z
  .string()
  .min(8, 'Пароль должен содержать минимум 8 символов')
  .max(128, 'Пароль слишком длинный')

export const registerSchema = z.object({
  email,
  password: passwordSchema,
})

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Пароль обязателен').max(128),
})

export type RegisterBody = z.infer<typeof registerSchema>
export type LoginBody = z.infer<typeof loginSchema>

export const productListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  q: z.string().trim().max(255).optional(),
})

export type ProductListQuery = z.infer<typeof productListQuerySchema>

export const idParamSchema = z.object({
  id: z.uuid('Некорректный идентификатор'),
})

export type IdParam = z.infer<typeof idParamSchema>
