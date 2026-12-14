import { describe, expect, it } from 'vitest'

import { MIN_PASSWORD_LENGTH, passwordValidationError } from '@/lib/validation'

describe('passwordValidationError', () => {
  it('требует минимум 12 символов без ограничений по категориям', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12)
    expect(passwordValidationError('')).toBe('Укажите пароль')
    expect(passwordValidationError('a'.repeat(11))).toBe('Минимум 12 символов')
    expect(passwordValidationError('a'.repeat(12))).toBeNull()
    expect(passwordValidationError('короткийпароль')).toBeNull()
  })
})
