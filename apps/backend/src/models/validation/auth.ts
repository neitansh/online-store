import { z } from 'zod'

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, 'Email слишком длинный')
  .refine((value) => z.email().safeParse(value).success, 'Некорректный email')

export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_LENGTH = 128

export const WEAK_PASSWORDS = new Set([
  '123456789012',
  '1234567890123',
  '12345678901234',
  '111111111111',
  '000000000000',
  'password1234',
  'password12345',
  'password123456',
  'qwertyuiop12',
  'qwertyuiop123',
  'qwerty123456',
  'admin1234567',
  'administrator',
  'iloveyou1234',
  'welcome12345',
  'letmein12345',
  'football1234',
  'monkey123456',
  'dragon123456',
  'sunshine1234',
])

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Пароль должен содержать минимум ${PASSWORD_MIN_LENGTH} символов`)
  .max(PASSWORD_MAX_LENGTH, 'Пароль слишком длинный')
  .superRefine((value, ctx) => {
    const normalized = value.trim().toLowerCase()

    if (WEAK_PASSWORDS.has(normalized) || /^(.)\1+$/.test(value)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Пароль слишком распространённый или простой',
      })
    }
  })

export const registerSchema = z.strictObject({
  email,
  password: passwordSchema,
})

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, 'Пароль обязателен').max(PASSWORD_MAX_LENGTH, 'Пароль слишком длинный'),
})

export type RegisterBody = z.infer<typeof registerSchema>
export type LoginBody = z.infer<typeof loginSchema>
