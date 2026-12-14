import { describe, expect, it } from 'vitest'

import { productSummary } from '@/lib/catalog'

describe('productSummary', () => {
  it('возвращает содержательное описание без дублирования tagline', () => {
    expect(
      productSummary({
        description: '  Мощная   сборка\nдля работы  ',
        tagline: 'Одна фраза',
      }),
    ).toBe('Мощная сборка для работы')
  })

  it('использует tagline как fallback при пустом описании', () => {
    expect(productSummary({ description: null, tagline: 'Одна фраза' })).toBe('Одна фраза')
    expect(productSummary({ description: '   ', tagline: 'Одна фраза' })).toBe('Одна фраза')
  })

  it('не дублирует одинаковые description и tagline', () => {
    expect(
      productSummary({ description: 'Одна фраза', tagline: ' Одна   фраза ' }),
    ).toBe('Одна фраза')
  })

  it('возвращает null, если описания и подписи нет', () => {
    expect(productSummary({ description: null, tagline: null })).toBeNull()
    expect(productSummary({ description: '', tagline: '' })).toBeNull()
  })
})
