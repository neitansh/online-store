import { describe, expect, it } from 'vitest'

import { formatMoney, isValidMoneyInput, normalizeMoneyInput } from '@/lib/money'

const NBSP = '\u00a0'

describe('formatMoney', () => {
  it('форматирует Decimal-строку с копейками и разрядами', () => {
    expect(formatMoney('998.00')).toBe(`998,00${NBSP}₽`)
    expect(formatMoney('1234567.50')).toBe(`1${NBSP}234${NBSP}567,50${NBSP}₽`)
  })

  it('дополняет дробную часть и сохраняет знак', () => {
    expect(formatMoney('19.9')).toBe(`19,90${NBSP}₽`)
    expect(formatMoney('0')).toBe(`0,00${NBSP}₽`)
    expect(formatMoney('-1500.05')).toBe(`\u22121${NBSP}500,05${NBSP}₽`)
  })

  it('не теряет точность на больших суммах', () => {
    expect(formatMoney('9999999999.99')).toBe(`9${NBSP}999${NBSP}999${NBSP}999,99${NBSP}₽`)
  })

  it('возвращает прочерк для пустых и невалидных значений', () => {
    expect(formatMoney(null)).toBe('—')
    expect(formatMoney(undefined)).toBe('—')
    expect(formatMoney('')).toBe('—')
    expect(formatMoney('abc')).toBe('—')
    expect(formatMoney('12,50')).toBe('—')
  })
})

describe('admin price input', () => {
  it('принимает целые и дробные значения до двух знаков', () => {
    expect(isValidMoneyInput('1999')).toBe(true)
    expect(isValidMoneyInput('1999.9')).toBe(true)
    expect(isValidMoneyInput('1999.99')).toBe(true)
  })

  it('отклоняет лишние знаки и мусор', () => {
    expect(isValidMoneyInput('1999.999')).toBe(false)
    expect(isValidMoneyInput('-10')).toBe(false)
    expect(isValidMoneyInput('1e3')).toBe(false)
    expect(isValidMoneyInput('')).toBe(false)
  })

  it('нормализует ввод без арифметики над float', () => {
    expect(normalizeMoneyInput('1999')).toBe('1999.00')
    expect(normalizeMoneyInput('7.5')).toBe('7.50')
    expect(normalizeMoneyInput('0.1')).toBe('0.10')
  })
})
