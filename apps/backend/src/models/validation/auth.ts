import { z } from 'zod'

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, 'Email слишком длинный')
  .refine((value) => z.email().safeParse(value).success, 'Некорректный email')

export const passwordSchema = z
  .string()
  .min(8, 'Пароль должен содержать минимум 8 символов')
  .max(128, 'Пароль слишком длинный')

export const registerSchema = z.strictObject({
  email,
  password: passwordSchema,
})

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, 'Пароль обязателен').max(128, 'Пароль слишком длинный'),
})

export type RegisterBody = z.infer<typeof registerSchema>
export type LoginBody = z.infer<typeof loginSchema>
