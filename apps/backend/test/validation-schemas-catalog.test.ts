import { describe, expect, it } from 'vitest'

import { productListQuerySchema } from '#/models/schemas'

function expectOk(input: unknown): {
  limit: number
  offset: number
  sort: string
  q?: string
  category?: string
  brand?: string
  minPrice?: string
  maxPrice?: string
  inStock?: boolean
} {
  const result = productListQuerySchema.safeParse(input)
  if (!result.success) {
    throw new Error(
      `Ожидался успешный разбор ${JSON.stringify(input)}, ошибки: ${JSON.stringify(
        result.error.issues.map((issue) => issue.path.join('.')),
      )}`,
    )
  }
  return result.data
}

function expectFail(input: unknown, expectedPath?: string): void {
  const result = productListQuerySchema.safeParse(input)
  expect(result.success, `Ожидалась ошибка для ${JSON.stringify(input)}`).toBe(false)
  if (result.success) return

  expect(result.error.issues.length).toBeGreaterThan(0)
  if (expectedPath !== undefined) {
    const paths = result.error.issues.map((issue) => issue.path.join('.'))
    expect(paths).toContain(expectedPath)
  }
}

describe('productListQuerySchema: пагинация по умолчанию', () => {
  it('пустой объект даёт limit 20, offset 0 и sort newest', () => {
    const data = expectOk({})
    expect(data.limit).toBe(20)
    expect(data.offset).toBe(0)
    expect(data.sort).toBe('newest')
  })

  it('значения по умолчанию применяются к undefined-полям', () => {
    const data = expectOk({ limit: undefined, offset: undefined, sort: undefined })
    expect(data.limit).toBe(20)
    expect(data.offset).toBe(0)
    expect(data.sort).toBe('newest')
  })
})

describe('productListQuerySchema: limit', () => {
  it.each(['1', '20', '100'])('принимает limit=%s', (value) => {
    expect(expectOk({ limit: value }).limit).toBe(Number(value))
  })

  it.each(['0', '101', '1000', '-1', '1.5', 'abc', ''])('отклоняет limit=%j', (value) => {
    expectFail({ limit: value })
  })

  it('отклоняет limit с ведущими пробелами', () => {
    expectFail({ limit: ' 20' })
  })
})

describe('productListQuerySchema: offset', () => {
  it.each(['0', '20', '9999999'])('принимает offset=%s', (value) => {
    expect(expectOk({ offset: value }).offset).toBe(Number(value))
  })

  it.each(['10000000', '-1', '1.5', 'abc'])('отклоняет offset=%j', (value) => {
    expectFail({ offset: value })
  })

  it('отклоняет пустой offset', () => {
    expectFail({ offset: '' })
  })
})

describe('productListQuerySchema: поисковый запрос q', () => {
  it('отсутствие q допустимо', () => {
    expect(expectOk({}).q).toBeUndefined()
  })

  it('короткий запрос допустим', () => {
    expect(expectOk({ q: 'abc' }).q).toBe('abc')
  })

  it('запрос длиной 255 символов допустим', () => {
    const value = 'a'.repeat(255)
    expect(expectOk({ q: value }).q).toBe(value)
  })

  it('пустая строка отклоняется', () => {
    expectFail({ q: '' })
  })

  it('строка из пробелов отклоняется после trim', () => {
    expectFail({ q: '   ' })
  })

  it('запрос длиной 256 символов отклоняется', () => {
    expectFail({ q: 'a'.repeat(256) })
  })

  it('не строка отклоняется', () => {
    expectFail({ q: 123 })
  })

  it('массив отклоняется', () => {
    expectFail({ q: ['abc'] })
  })
})

describe('productListQuerySchema: sort', () => {
  it.each(['newest', 'price_asc', 'price_desc', 'name'])('принимает sort=%s', (value) => {
    expect(expectOk({ sort: value }).sort).toBe(value)
  })

  it.each(['price', 'NEWEST', ''])('отклоняет sort=%j', (value) => {
    expectFail({ sort: value })
  })

  it('отклоняет sort как число', () => {
    expectFail({ sort: 1 })
  })
})

describe('productListQuerySchema: category', () => {
  it.each(['GPU', 'OTHER', 'PREBUILT'])('принимает category=%s', (value) => {
    expect(expectOk({ category: value }).category).toBe(value)
  })

  it.each(['gpu', 'UNKNOWN', ''])('отклоняет category=%j', (value) => {
    expectFail({ category: value })
  })

  it('отсутствие category допустимо', () => {
    expect(expectOk({}).category).toBeUndefined()
  })
})

describe('productListQuerySchema: brand', () => {
  it('принимает lowercase-бренд', () => {
    expect(expectOk({ brand: 'asus' }).brand).toBe('asus')
  })

  it('обрезает пробелы по краям', () => {
    expect(expectOk({ brand: '  asus  ' }).brand).toBe('asus')
  })

  it('принимает бренд длиной 80 символов', () => {
    const value = 'b'.repeat(80)
    expect(expectOk({ brand: value }).brand).toBe(value)
  })

  it('отклоняет пустую строку', () => {
    expectFail({ brand: '' })
  })

  it('отклоняет строку из пробелов', () => {
    expectFail({ brand: '   ' })
  })

  it('отклоняет бренд длиной 81 символ', () => {
    expectFail({ brand: 'b'.repeat(81) })
  })

  it('отсутствие brand допустимо', () => {
    expect(expectOk({}).brand).toBeUndefined()
  })
})

describe('productListQuerySchema: minPrice и maxPrice', () => {
  it.each(['0', '1', '1.2', '1.23', '1000000000.00'])(
    'принимает minPrice=%s',
    (value) => {
      expect(expectOk({ minPrice: value }).minPrice).toBe(value)
    },
  )

  it.each(['0', '1', '1.2', '1.23', '1000000000.00'])(
    'принимает maxPrice=%s',
    (value) => {
      expect(expectOk({ maxPrice: value }).maxPrice).toBe(value)
    },
  )

  it.each(['1.234', '-1', '1e3', 'abc', ''])('отклоняет minPrice=%j', (value) => {
    expectFail({ minPrice: value })
  })

  it.each(['1.234', '-1', '1e3', 'abc', ''])('отклоняет maxPrice=%j', (value) => {
    expectFail({ maxPrice: value })
  })

  it('отклоняет minPrice как число', () => {
    expectFail({ minPrice: 10 })
  })

  it('отклоняет minPrice больше maxPrice с путём maxPrice', () => {
    expectFail({ minPrice: '10.00', maxPrice: '9.99' }, 'maxPrice')
  })

  it('разрешает равные minPrice и maxPrice', () => {
    const data = expectOk({ minPrice: '10.00', maxPrice: '10.00' })
    expect(data.minPrice).toBe('10.00')
    expect(data.maxPrice).toBe('10.00')
  })

  it('сравнение цен идёт в копейках, а не лексикографически', () => {
    expectOk({ minPrice: '9.00', maxPrice: '10.00' })
    expectFail({ minPrice: '10.00', maxPrice: '9.00' }, 'maxPrice')
  })

  it('одна граница без второй допустима', () => {
    expect(expectOk({ minPrice: '5.00' }).maxPrice).toBeUndefined()
    expect(expectOk({ maxPrice: '5.00' }).minPrice).toBeUndefined()
  })
})

describe('productListQuerySchema: inStock', () => {
  it('разбирает "true" в true', () => {
    expect(expectOk({ inStock: 'true' }).inStock).toBe(true)
  })

  it('разбирает "false" в false', () => {
    expect(expectOk({ inStock: 'false' }).inStock).toBe(false)
  })

  it('отсутствие inStock допустимо', () => {
    expect(expectOk({}).inStock).toBeUndefined()
  })

  it.each(['1', '0', 'TRUE', 'yes', ''])('отклоняет inStock=%j', (value) => {
    expectFail({ inStock: value })
  })

  it('отклоняет inStock как boolean', () => {
    expectFail({ inStock: true })
  })
})

describe('productListQuerySchema: строгость объекта', () => {
  it('отклоняет неизвестное поле userId', () => {
    expectFail({ userId: '2a0f0c8e-1a53-4d4a-9d3e-4f1a8e9b7c60' })
  })

  it('отклоняет неизвестное поле в camelCase, похожее на известное', () => {
    expectFail({ minprice: '10.00' })
  })

  it('принимает все известные поля одновременно', () => {
    const data = expectOk({
      limit: '100',
      offset: '20',
      q: 'rtx',
      sort: 'price_desc',
      category: 'GPU',
      brand: 'asus',
      minPrice: '1.00',
      maxPrice: '1000000000.00',
      inStock: 'true',
    })
    expect(data).toEqual({
      limit: 100,
      offset: 20,
      q: 'rtx',
      sort: 'price_desc',
      category: 'GPU',
      brand: 'asus',
      minPrice: '1.00',
      maxPrice: '1000000000.00',
      inStock: true,
    })
  })
})
