import { describe, expect, it } from 'vitest'

import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminRoleSchema,
  adminUserListQuerySchema,
} from '#/models/schemas'

interface Issue {
  code: string
  path: Array<string | number | symbol>
  message: string
}

interface ParseFailure {
  success: false
  error: { issues: Issue[] }
}

function issuesOf(result: { success: boolean; error?: { issues: Issue[] } }): Issue[] {
  return result.success || !result.error ? [] : result.error.issues
}

/** Утверждение «поле отклонено» без привязки к тексту сообщения. */
function expectInvalidAt(
  result: { success: boolean; error?: { issues: Issue[] } },
  path: string,
): void {
  expect(result.success).toBe(false)
  expect(issuesOf(result).some((issue) => issue.path.join('.') === path)).toBe(true)
}

function expectUnrecognizedKey(result: { success: boolean; error?: { issues: Issue[] } }): void {
  expect(result.success).toBe(false)
  expect(issuesOf(result).some((issue) => issue.code === 'unrecognized_keys')).toBe(true)
}

function dataOf<T>(result: { success: true; data: T } | ParseFailure): T {
  if (!result.success) {
    throw new Error(`Ожидался успешный разбор, получены issues: ${JSON.stringify(result.error.issues)}`)
  }

  return result.data
}

const BASE_PRODUCT = { name: 'Кружка', price: '19.50' } as const

function product(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...BASE_PRODUCT, ...patch }
}

describe('adminProductCreateSchema: минимальный ввод и дефолты', () => {
  it('принимает минимальный набор {name, price}', () => {
    const result = adminProductCreateSchema.safeParse(BASE_PRODUCT)

    expect(result.success).toBe(true)
    expect(dataOf(result)).toEqual({
      name: 'Кружка',
      price: '19.50',
      stock: 0,
      isActive: true,
      category: 'OTHER',
      isFeatured: false,
    })
  })

  it('не добавляет description, imageUrl, brand, tagline без ввода', () => {
    const parsed = dataOf(adminProductCreateSchema.safeParse(BASE_PRODUCT))

    expect(parsed).not.toHaveProperty('description')
    expect(parsed).not.toHaveProperty('imageUrl')
    expect(parsed).not.toHaveProperty('brand')
    expect(parsed).not.toHaveProperty('tagline')
  })

  it('не переопределяет явно переданные значения дефолтами', () => {
    const parsed = dataOf(
      adminProductCreateSchema.safeParse(
        product({ stock: 7, isActive: false, category: 'GPU', isFeatured: true }),
      ),
    )

    expect(parsed.stock).toBe(7)
    expect(parsed.isActive).toBe(false)
    expect(parsed.category).toBe('GPU')
    expect(parsed.isFeatured).toBe(true)
  })

  it('отклоняет отсутствие name', () => {
    const withoutName = { ...product() }
    delete withoutName['name']

    expectInvalidAt(adminProductCreateSchema.safeParse(withoutName), 'name')
  })

  it('отклоняет отсутствие price', () => {
    const withoutPrice = { ...product() }
    delete withoutPrice['price']

    expectInvalidAt(adminProductCreateSchema.safeParse(withoutPrice), 'price')
  })

  it('отклоняет пустой объект', () => {
    const result = adminProductCreateSchema.safeParse({})

    expectInvalidAt(result, 'name')
    expectInvalidAt(result, 'price')
  })

  it.each(['id', 'createdAt', 'updatedAt', 'specs'])('отклоняет неизвестное поле %s', (key) => {
    expectUnrecognizedKey(adminProductCreateSchema.safeParse(product({ [key]: 'x' })))
  })

  it('отклоняет неизвестное поле __proto__', () => {
    const input: unknown = JSON.parse(
      '{"name":"Кружка","price":"1.00","__proto__":{"admin":true}}',
    )

    expect(Object.keys(input as Record<string, unknown>)).toContain('__proto__')
    expectUnrecognizedKey(adminProductCreateSchema.safeParse(input))
  })

  it('отклоняет неизвестное поле-прототип pollution через constructor', () => {
    expectUnrecognizedKey(
      adminProductCreateSchema.safeParse(product({ constructor: { prototype: {} } })),
    )
  })
})

describe('adminProductCreateSchema: stock', () => {
  it.each([0, 1, 1_000_000])('принимает stock = %i', (stock) => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ stock }))).stock).toBe(stock)
  })

  it.each([-1, 1_000_001, 1.5, -0.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'отклоняет stock = %s',
    (stock) => {
      expectInvalidAt(adminProductCreateSchema.safeParse(product({ stock })), 'stock')
    },
  )

  it("отклоняет строку '5' вместо числа", () => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ stock: '5' })), 'stock')
  })
})

describe('adminProductCreateSchema: price как денежная строка', () => {
  it.each(['0', '1', '1.2', '1.23', '9999999999.99'])('принимает price = %s', (price) => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ price }))).price).toBe(price)
  })

  it.each(['1.234', '-1', '1e3', '1,23', '', '.5', '1.', 'abc', '10000000000'])(
    'отклоняет price = %s',
    (price) => {
      expectInvalidAt(adminProductCreateSchema.safeParse(product({ price })), 'price')
    },
  )

  it("тримит price ' 1.00 '", () => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ price: ' 1.00 ' }))).price).toBe(
      '1.00',
    )
  })

  it.each([1, 1.23, null, ['1.00']])('отклоняет нестроковый price = %s', (price) => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ price })), 'price')
  })
})

describe('adminProductCreateSchema: imageUrl', () => {
  it.each([
    'https://example.com/a.png',
    'http://example.com/a.png',
    '/products/a.png',
    '/a.png?x=1#frag',
  ])('принимает imageUrl = %s', (imageUrl) => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ imageUrl }))).imageUrl).toBe(imageUrl)
  })

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:image/png;base64,xx',
    '//evil.example/a.png',
    'https://user:pass@example.com/a.png',
    'products/a.png',
    'ftp://example.com/a.png',
    'not a url',
    '',
    '   ',
  ])('отклоняет imageUrl = %s', (imageUrl) => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ imageUrl })), 'imageUrl')
  })

  it('принимает imageUrl = null', () => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ imageUrl: null }))).imageUrl).toBeNull()
  })
})

describe('adminProductCreateSchema: name', () => {
  it.each([1, 255])('принимает name длиной %i', (length) => {
    const name = 'Я'.repeat(length)
    const parsed = dataOf(adminProductCreateSchema.safeParse(product({ name })))

    expect(parsed.name).toBe(name)
  })

  it('отклоняет name длиной 256', () => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ name: 'Я'.repeat(256) })), 'name')
  })

  it.each(['', '   '])('отклоняет пустой name %j', (name) => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ name })), 'name')
  })

  it('тримит name', () => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ name: '  Кружка  ' }))).name).toBe(
      'Кружка',
    )
  })

  it('отклоняет нестроковый name', () => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ name: 42 })), 'name')
  })
})

describe('adminProductCreateSchema: description', () => {
  it('принимает description = null', () => {
    expect(
      dataOf(adminProductCreateSchema.safeParse(product({ description: null }))).description,
    ).toBeNull()
  })

  it.each([1, 5000])('принимает description длиной %i', (length) => {
    const description = 'a'.repeat(length)

    expect(
      dataOf(adminProductCreateSchema.safeParse(product({ description }))).description,
    ).toBe(description)
  })

  it('отклоняет description длиной 5001', () => {
    expectInvalidAt(
      adminProductCreateSchema.safeParse(product({ description: 'a'.repeat(5001) })),
      'description',
    )
  })
})

describe('adminProductCreateSchema: category и boolean-флаги', () => {
  it.each(['PREBUILT', 'GPU', 'OTHER', 'PERIPHERAL'])('принимает category = %s', (category) => {
    expect(dataOf(adminProductCreateSchema.safeParse(product({ category }))).category).toBe(category)
  })

  it.each(['gpu', 'UNKNOWN', '', null])('отклоняет category = %s', (category) => {
    expectInvalidAt(adminProductCreateSchema.safeParse(product({ category })), 'category')
  })

  it.each([['isActive', true], ['isActive', false], ['isFeatured', true], ['isFeatured', false]])(
    'принимает %s = %s',
    (key, value) => {
      expect(dataOf(adminProductCreateSchema.safeParse(product({ [key as string]: value })))).toHaveProperty(
        String(key),
        value,
      )
    },
  )

  it.each([['isActive'], ['isFeatured']])('отклоняет %s не-boolean', (key) => {
    for (const value of ['true', 1, null]) {
      expectInvalidAt(adminProductCreateSchema.safeParse(product({ [String(key)]: value })), String(key))
    }
  })
})

describe('adminProductUpdateSchema', () => {
  it('отклоняет пустой объект', () => {
    const result = adminProductUpdateSchema.safeParse({})

    expect(result.success).toBe(false)
    expect(issuesOf(result).length).toBeGreaterThan(0)
  })

  it('принимает частичное обновление {stock: 5}', () => {
    const parsed = dataOf(adminProductUpdateSchema.safeParse({ stock: 5 }))

    expect(parsed).toEqual({ stock: 5 })
  })

  it('не подставляет дефолты при частичном обновлении', () => {
    const parsed = dataOf(adminProductUpdateSchema.safeParse({ name: 'Кружка' }))

    expect(parsed).toEqual({ name: 'Кружка' })
    expect(parsed).not.toHaveProperty('stock')
    expect(parsed).not.toHaveProperty('isActive')
    expect(parsed).not.toHaveProperty('category')
    expect(parsed).not.toHaveProperty('isFeatured')
    expect(parsed).not.toHaveProperty('price')
  })

  it('принимает отдельные поля по одному', () => {
    const singleFieldCases: Array<Record<string, unknown>> = [
      { name: 'Кружка' },
      { price: '1.00' },
      { isActive: false },
      { isFeatured: true },
      { category: 'CPU' },
      { stock: 0 },
      { description: null },
      { imageUrl: '/a.png' },
      { brand: 'ACME' },
      { tagline: 'Коротко' },
    ]

    for (const input of singleFieldCases) {
      expect(dataOf(adminProductUpdateSchema.safeParse(input))).toEqual(input)
    }
  })

  it.each(['id', 'createdAt', 'specs', 'role'])('отклоняет неизвестное поле %s', (key) => {
    expectUnrecognizedKey(adminProductUpdateSchema.safeParse({ [key]: 'x' }))
  })

  it('применяет те же правила к значениям полей', () => {
    expectInvalidAt(adminProductUpdateSchema.safeParse({ stock: -1 }), 'stock')
    expectInvalidAt(adminProductUpdateSchema.safeParse({ price: '1.234' }), 'price')
    expectInvalidAt(adminProductUpdateSchema.safeParse({ name: '' }), 'name')
    expectInvalidAt(adminProductUpdateSchema.safeParse({ imageUrl: 'javascript:alert(1)' }), 'imageUrl')
  })
})

describe('adminRoleSchema', () => {
  it.each(['USER', 'ADMIN'])('принимает role = %s', (role) => {
    expect(dataOf(adminRoleSchema.safeParse({ role }))).toEqual({ role })
  })

  it.each(['SUPERUSER', 'user', 'admin', '', null, 1])('отклоняет role = %s', (role) => {
    expectInvalidAt(adminRoleSchema.safeParse({ role }), 'role')
  })

  it('отклоняет отсутствие role', () => {
    expectInvalidAt(adminRoleSchema.safeParse({}), 'role')
  })

  it.each(['id', 'email', 'isActive'])('отклоняет лишнее поле %s', (key) => {
    expectUnrecognizedKey(adminRoleSchema.safeParse({ role: 'ADMIN', [key]: 'x' }))
  })
})

describe('adminUserListQuerySchema', () => {
  it('без параметров отдаёт limit 20 и offset 0', () => {
    const parsed = dataOf(adminUserListQuerySchema.safeParse({}))

    expect(parsed.limit).toBe(20)
    expect(parsed.offset).toBe(0)
    expect(parsed).not.toHaveProperty('q')
  })

  it.each([['1', 1], ['20', 20], ['100', 100]] as const)(
    'принимает limit = %s и приводит к числу',
    (limit, expected) => {
      expect(dataOf(adminUserListQuerySchema.safeParse({ limit })).limit).toBe(expected)
    },
  )

  it.each(['0', '101', '1.5', 'abc', '-1', '', '0001', ' 1 '])(
    'отклоняет limit = %j',
    (limit) => {
      expectInvalidAt(adminUserListQuerySchema.safeParse({ limit }), 'limit')
    },
  )

  it('отклоняет limit числом вместо строки', () => {
    expectInvalidAt(adminUserListQuerySchema.safeParse({ limit: 10 }), 'limit')
  })

  it.each([['0', 0], ['9999999', 9_999_999]] as const)(
    'принимает offset = %s и приводит к числу',
    (offset, expected) => {
      expect(dataOf(adminUserListQuerySchema.safeParse({ offset })).offset).toBe(expected)
    },
  )

  it.each(['10000000', '-1', '1.5', 'abc', ''])('отклоняет offset = %j', (offset) => {
    expectInvalidAt(adminUserListQuerySchema.safeParse({ offset }), 'offset')
  })

  it.each([1, 255])('принимает q длиной %i', (length) => {
    const q = 'a'.repeat(length)

    expect(dataOf(adminUserListQuerySchema.safeParse({ q })).q).toBe(q)
  })

  it('отклоняет q длиной 256', () => {
    expectInvalidAt(adminUserListQuerySchema.safeParse({ q: 'a'.repeat(256) }), 'q')
  })

  it.each(['', '   '])('отклоняет пустой q %j', (q) => {
    expectInvalidAt(adminUserListQuerySchema.safeParse({ q }), 'q')
  })

  it('тримит q', () => {
    expect(dataOf(adminUserListQuerySchema.safeParse({ q: '  иван  ' })).q).toBe('иван')
  })

  it('принимает q вместе с пагинацией', () => {
    const parsed = dataOf(adminUserListQuerySchema.safeParse({ q: 'иван', limit: '5', offset: '10' }))

    expect(parsed).toEqual({ q: 'иван', limit: 5, offset: 10 })
  })

  it.each(['page', 'sort', 'role', 'active'])('отклоняет неизвестный параметр %s', (key) => {
    expectUnrecognizedKey(adminUserListQuerySchema.safeParse({ [key]: '1' }))
  })
})
