import { describe, expect, it } from 'vitest'

import { clampPageNumber, pageCount } from '@/lib/pagination'

describe('pagination helpers', () => {
  it('pageCount возвращает минимум одну страницу', () => {
    expect(pageCount(0, 12)).toBe(1)
    expect(pageCount(-10, 12)).toBe(1)
    expect(pageCount(12, 12)).toBe(1)
    expect(pageCount(13, 12)).toBe(2)
    expect(pageCount(25, 10)).toBe(3)
    expect(pageCount(10, 0)).toBe(1)
    expect(pageCount(Number.NaN, 10)).toBe(1)
  })

  it('clampPageNumber срезает страницу до последней доступной', () => {
    expect(clampPageNumber(99, 25, 10)).toBe(3)
    expect(clampPageNumber(3, 25, 10)).toBe(3)
    expect(clampPageNumber(99, 0, 10)).toBe(1)
    expect(clampPageNumber(0, 25, 10)).toBe(1)
    expect(clampPageNumber(Number.NaN, 25, 10)).toBe(1)
  })
})
