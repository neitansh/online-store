import { describe, expect, it } from 'vitest'

import { loginSchema, registerSchema } from '#/models/schemas'

interface Issue {
  code: string
  path: Array<string | number | symbol>
  message: string
}

function issuesOf(result: { success: boolean; error?: { issues: Issue[] } }): Issue[] {
  return result.success || !result.error ? [] : result.error.issues
}

/** Утверждение «поле отклонено» без привязки к тексту сообщения. */
function expectInvalidAt(result: { success: boolean; error?: { issues: Issue[] } }, path: string): void {
  expect(result.success).toBe(false)

  const issues = issuesOf(result)

  expect(issues.length).toBeGreaterThan(0)
  expect(issues.some((issue) => issue.path.join('.') === path)).toBe(true)
}

function expectUnrecognizedKey(result: { success: boolean; error?: { issues: Issue[] } }): void {
  expect(result.success).toBe(false)
  expect(issuesOf(result).some((issue) => issue.code === 'unrecognized_keys')).toBe(true)
}

const VALID_PASSWORD = 'correct-horse-battery'
const VALID_EMAIL = 'user@example.com'

describe('registerSchema', () => {
  it('принимает валидные email и password', () => {
    const result = registerSchema.safeParse({ email: VALID_EMAIL, password: VALID_PASSWORD })

    expect(result.success).toBe(true)
    expect(result.success ? result.data : null).toEqual({
      email: VALID_EMAIL,
      password: VALID_PASSWORD,
    })
  })

  it('нормализует email: trim и lowercase в output', () => {
    const result = registerSchema.safeParse({
      email: '  User.Name+tag@Example.COM  ',
      password: VALID_PASSWORD,
    })

    expect(result.success).toBe(true)
    expect(result.success ? result.data.email : null).toBe('user.name+tag@example.com')
  })

  it('не меняет пароль: регистр и внутренние пробелы сохраняются', () => {
    const password = ' Pass Word 1 '
    const result = registerSchema.safeParse({ email: VALID_EMAIL, password })

    expect(result.success).toBe(true)
    expect(result.success ? result.data.password : null).toBe(password)
  })

  it('отклоняет отсутствие обоих полей с issues по каждому path', () => {
    const result = registerSchema.safeParse({})

    expectInvalidAt(result, 'email')
    expectInvalidAt(result, 'password')
    expect(issuesOf(result)).toHaveLength(2)
  })

  it('отклоняет отсутствие email', () => {
    expectInvalidAt(registerSchema.safeParse({ password: VALID_PASSWORD }), 'email')
  })

  it('отклоняет отсутствие password', () => {
    expectInvalidAt(registerSchema.safeParse({ email: VALID_EMAIL }), 'password')
  })

  it.each(['role', 'isAdmin', 'id', 'passwordHash', 'isBlocked', 'createdAt'])(
    'отклоняет неизвестное поле %s',
    (key) => {
      expectUnrecognizedKey(
        registerSchema.safeParse({ email: VALID_EMAIL, password: VALID_PASSWORD, [key]: 'x' }),
      )
    },
  )

  it('отклоняет роль ADMIN через поле role', () => {
    expectUnrecognizedKey(
      registerSchema.safeParse({
        email: VALID_EMAIL,
        password: VALID_PASSWORD,
        role: 'ADMIN',
      }),
    )
  })

  it.each(['user', 'user.example.com', '@example.com', 'user@', 'user@@example.com'])(
    'отклоняет email без корректного «@»: %s',
    (email) => {
      expectInvalidAt(registerSchema.safeParse({ email, password: VALID_PASSWORD }), 'email')
    },
  )

  it('отклоняет пустой email', () => {
    expectInvalidAt(registerSchema.safeParse({ email: '', password: VALID_PASSWORD }), 'email')
  })

  it('отклоняет email только из пробелов', () => {
    expectInvalidAt(registerSchema.safeParse({ email: '   ', password: VALID_PASSWORD }), 'email')
  })

  it('принимает email длиной 254 и 255 символов', () => {
    const local = 'a'.repeat(255 - '@example.com'.length)
    const email255 = `${local}@example.com`

    expect(email255).toHaveLength(255)
    expect(registerSchema.safeParse({ email: email255, password: VALID_PASSWORD }).success).toBe(true)
  })

  it('отклоняет email длиннее 255 символов', () => {
    const local = 'a'.repeat(256 - '@example.com'.length)
    const email256 = `${local}@example.com`

    expect(email256).toHaveLength(256)
    expectInvalidAt(registerSchema.safeParse({ email: email256, password: VALID_PASSWORD }), 'email')
  })

  it('отклоняет нестроковый email', () => {
    for (const email of [123, null, undefined, ['user@example.com'], { email: VALID_EMAIL }]) {
      expectInvalidAt(registerSchema.safeParse({ email, password: VALID_PASSWORD }), 'email')
    }
  })

  it.each([11, 129])('отклоняет password длиной %i', (length) => {
    const password = 'aB3!'.repeat(Math.ceil(length / 4)).slice(0, length)

    expectInvalidAt(registerSchema.safeParse({ email: VALID_EMAIL, password }), 'password')
  })

  it.each([12, 128])('принимает password длиной %i', (length) => {
    const password = 'StrongPass-2026!'.repeat(10).slice(0, length)
    const result = registerSchema.safeParse({ email: VALID_EMAIL, password })

    expect(result.success).toBe(true)
    expect(result.success ? result.data.password : null).toBe(password)
  })

  it.each(['123456789012', 'password1234', 'PASSWORD1234', 'aaaaaaaaaaaa'])(
    'отклоняет распространённый/очевидно слабый password: %s',
    (password) => {
      expectInvalidAt(registerSchema.safeParse({ email: VALID_EMAIL, password }), 'password')
    },
  )

  it('отклоняет пустой password', () => {
    expectInvalidAt(registerSchema.safeParse({ email: VALID_EMAIL, password: '' }), 'password')
  })

  it('отклоняет нестроковый password', () => {
    for (const password of [12345678, null, undefined, ['password'], { toString: 'x' }]) {
      expectInvalidAt(registerSchema.safeParse({ email: VALID_EMAIL, password }), 'password')
    }
  })

  it('отклоняет не-объектный ввод целиком', () => {
    for (const input of [null, undefined, 'user@example.com', 42, []]) {
      expect(registerSchema.safeParse(input).success).toBe(false)
    }
  })
})

describe('loginSchema', () => {
  it('принимает валидные email и password', () => {
    const result = loginSchema.safeParse({ email: VALID_EMAIL, password: 'short' })

    expect(result.success).toBe(true)
    expect(result.success ? result.data : null).toEqual({
      email: VALID_EMAIL,
      password: 'short',
    })
  })

  it('принимает password короче 8 символов (это не регистрация)', () => {
    expect(loginSchema.safeParse({ email: VALID_EMAIL, password: 'x' }).success).toBe(true)
  })

  it('нормализует email: trim и lowercase в output', () => {
    const result = loginSchema.safeParse({ email: '  USER@Example.Com  ', password: 'x' })

    expect(result.success).toBe(true)
    expect(result.success ? result.data.email : null).toBe('user@example.com')
  })

  it('отклоняет отсутствие обоих полей', () => {
    const result = loginSchema.safeParse({})

    expectInvalidAt(result, 'email')
    expectInvalidAt(result, 'password')
  })

  it('отклоняет отсутствие email', () => {
    expectInvalidAt(loginSchema.safeParse({ password: 'x' }), 'email')
  })

  it('отклоняет отсутствие password', () => {
    expectInvalidAt(loginSchema.safeParse({ email: VALID_EMAIL }), 'password')
  })

  it('отклоняет пустой password', () => {
    expectInvalidAt(loginSchema.safeParse({ email: VALID_EMAIL, password: '' }), 'password')
  })

  it('отклоняет password длиннее 128 символов', () => {
    expectInvalidAt(
      loginSchema.safeParse({ email: VALID_EMAIL, password: 'a'.repeat(129) }),
      'password',
    )
  })

  it('принимает password длиной 128 символов', () => {
    expect(loginSchema.safeParse({ email: VALID_EMAIL, password: 'a'.repeat(128) }).success).toBe(
      true,
    )
  })

  it('отклоняет нестроковый password', () => {
    expectInvalidAt(loginSchema.safeParse({ email: VALID_EMAIL, password: 123 }), 'password')
  })

  it.each(['role', 'isAdmin', 'id', 'passwordHash', 'isBlocked', 'createdAt', 'remember'])(
    'отклоняет неизвестное поле %s',
    (key) => {
      expectUnrecognizedKey(loginSchema.safeParse({ email: VALID_EMAIL, password: 'x', [key]: 1 }))
    },
  )

  it('отклоняет некорректный email', () => {
    expectInvalidAt(loginSchema.safeParse({ email: 'not-an-email', password: 'x' }), 'email')
  })
})
