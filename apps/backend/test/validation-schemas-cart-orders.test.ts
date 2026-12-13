import { describe, expect, it } from 'vitest'
import type { z } from 'zod'

import {
  cartAddSchema,
  cartUpdateSchema,
  idParamSchema,
  idempotencyKeySchema,
  orderListQuerySchema,
  orderStatusSchema,
} from '#/models/schemas'

const PRODUCT_ID = '2a0f0c8e-1a53-4d4a-9d3e-4f1a8e9b7c60'
const OTHER_UUID = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

function expectOk<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input)
  if (!result.success) {
    throw new Error(
      `Ожидался успешный разбор ${JSON.stringify(input)}, ошибки: ${JSON.stringify(
        result.error.issues.map((issue) => issue.path.join('.')),
      )}`,
    )
  }
  return result.data
}

function expectFail(schema: z.ZodType, input: unknown, expectedPath?: string): void {
  const result = schema.safeParse(input)
  expect(result.success, `Ожидалась ошибка для ${JSON.stringify(input)}`).toBe(false)
  if (result.success || expectedPath === undefined) return

  const paths = result.error.issues.map((issue) => issue.path.join('.'))
  expect(paths).toContain(expectedPath)
}

describe('cartAddSchema', () => {
  it('принимает корректное тело с quantity 1', () => {
    const data = expectOk(cartAddSchema, { productId: PRODUCT_ID, quantity: 1 })
    expect(data.productId).toBe(PRODUCT_ID)
    expect(data.quantity).toBe(1)
  })

  it('подставляет quantity по умолчанию', () => {
    expect(expectOk(cartAddSchema, { productId: PRODUCT_ID }).quantity).toBe(1)
  })

  it('подставляет quantity по умолчанию при quantity: undefined', () => {
    const data = expectOk(cartAddSchema, { productId: OTHER_UUID, quantity: undefined })
    expect(data.quantity).toBe(1)
  })

  it.each([99, 50, 1])('принимает quantity=%s', (quantity) => {
    expect(expectOk(cartAddSchema, { productId: PRODUCT_ID, quantity }).quantity).toBe(quantity)
  })

  it.each([0, -1, 100, 1.5])('отклоняет quantity=%s', (quantity) => {
    expectFail(cartAddSchema, { productId: PRODUCT_ID, quantity }, 'quantity')
  })

  it('отклоняет quantity как строку', () => {
    expectFail(cartAddSchema, { productId: PRODUCT_ID, quantity: '2' }, 'quantity')
  })

  it('отклоняет отсутствие productId', () => {
    expectFail(cartAddSchema, { quantity: 1 }, 'productId')
  })

  it('отклоняет пустой объект', () => {
    expectFail(cartAddSchema, {})
  })

  it.each(['not-a-uuid', '', '42', '2a0f0c8e-1a53-4d4a-9d3e-4f1a8e9b7c6'])(
    'отклоняет некорректный productId=%j',
    (productId) => {
      expectFail(cartAddSchema, { productId, quantity: 1 }, 'productId')
    },
  )

  it('отклоняет productId как число', () => {
    expectFail(cartAddSchema, { productId: 42, quantity: 1 }, 'productId')
  })

  it('отклоняет лишнее поле userId', () => {
    expectFail(cartAddSchema, { productId: PRODUCT_ID, quantity: 1, userId: OTHER_UUID })
  })

  it('отклоняет лишнее поле price', () => {
    expectFail(cartAddSchema, { productId: PRODUCT_ID, quantity: 1, price: '1.00' })
  })

  it('отклоняет null как тело', () => {
    expectFail(cartAddSchema, null)
  })
})

describe('cartUpdateSchema', () => {
  it.each([1, 99, 50])('принимает quantity=%s', (quantity) => {
    expect(expectOk(cartUpdateSchema, { quantity }).quantity).toBe(quantity)
  })

  it.each([0, 100, -1, 1.5])('отклоняет quantity=%s', (quantity) => {
    expectFail(cartUpdateSchema, { quantity }, 'quantity')
  })

  it('отклоняет quantity как строку', () => {
    expectFail(cartUpdateSchema, { quantity: '2' }, 'quantity')
  })

  it('отклоняет пустой объект и не подставляет значение по умолчанию', () => {
    expectFail(cartUpdateSchema, {}, 'quantity')
  })

  it('отклоняет отсутствие quantity', () => {
    expectFail(cartUpdateSchema, { productId: PRODUCT_ID })
  })

  it('отклоняет лишнее поле productId', () => {
    expectFail(cartUpdateSchema, { quantity: 2, productId: PRODUCT_ID })
  })

  it('отклоняет лишнее поле userId', () => {
    expectFail(cartUpdateSchema, { quantity: 2, userId: OTHER_UUID })
  })
})

describe('idParamSchema', () => {
  it('принимает корректный uuid', () => {
    expect(expectOk(idParamSchema, { id: PRODUCT_ID }).id).toBe(PRODUCT_ID)
  })

  it.each(['42', 'abc', ''])('отклоняет id=%j', (id) => {
    expectFail(idParamSchema, { id }, 'id')
  })

  it.each([
    '2a0f0c8e-1a53-4d4a-9d3e-4f1a8e9b7c6',
    '2a0f0c8e1a534d4a9d3e4f1a8e9b7c60',
    'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz',
  ])('отклоняет не-uuid %j', (id) => {
    expectFail(idParamSchema, { id }, 'id')
  })

  it('отклоняет отсутствие id', () => {
    expectFail(idParamSchema, {}, 'id')
  })

  it('отклоняет лишний ключ', () => {
    expectFail(idParamSchema, { id: PRODUCT_ID, extra: 'x' })
  })

  it('отклоняет null вместо id', () => {
    expectFail(idParamSchema, { id: null }, 'id')
  })

  it('отклоняет null вместо объекта', () => {
    expectFail(idParamSchema, null)
  })
})

describe('orderStatusSchema', () => {
  it.each(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'])(
    'принимает status=%s',
    (status) => {
      expect(expectOk(orderStatusSchema, { status }).status).toBe(status)
    },
  )

  it.each(['REFUNDED', 'pending', '', 'Paid'])('отклоняет status=%j', (status) => {
    expectFail(orderStatusSchema, { status }, 'status')
  })

  it('отклоняет отсутствие status', () => {
    expectFail(orderStatusSchema, {}, 'status')
  })

  it('отклоняет status как число', () => {
    expectFail(orderStatusSchema, { status: 1 }, 'status')
  })

  it('отклоняет лишнее поле', () => {
    expectFail(orderStatusSchema, { status: 'PAID', note: 'x' })
  })

  it('отклоняет лишнее поле userId', () => {
    expectFail(orderStatusSchema, { status: 'PAID', userId: OTHER_UUID })
  })
})

describe('orderListQuerySchema', () => {
  it('пустой объект даёт limit 20 и offset 0', () => {
    const data = expectOk(orderListQuerySchema, {})
    expect(data.limit).toBe(20)
    expect(data.offset).toBe(0)
    expect(data.status).toBeUndefined()
  })

  it.each(['1', '20', '100'])('принимает limit=%s', (limit) => {
    expect(expectOk(orderListQuerySchema, { limit }).limit).toBe(Number(limit))
  })

  it.each(['0', '101', '1000', '-1', '1.5', 'abc', ''])('отклоняет limit=%j', (limit) => {
    expectFail(orderListQuerySchema, { limit }, 'limit')
  })

  it.each(['0', '20', '9999999'])('принимает offset=%s', (offset) => {
    expect(expectOk(orderListQuerySchema, { offset }).offset).toBe(Number(offset))
  })

  it.each(['10000000', '-1', '1.5', 'abc', ''])('отклоняет offset=%j', (offset) => {
    expectFail(orderListQuerySchema, { offset }, 'offset')
  })

  it.each(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'])(
    'принимает status=%s',
    (status) => {
      expect(expectOk(orderListQuerySchema, { status }).status).toBe(status)
    },
  )

  it('отсутствие status допустимо', () => {
    expect(expectOk(orderListQuerySchema, {}).status).toBeUndefined()
  })

  it.each(['REFUNDED', 'pending', '', 'PAID '])('отклоняет status=%j', (status) => {
    expectFail(orderListQuerySchema, { status }, 'status')
  })

  it('отклоняет неизвестный параметр', () => {
    expectFail(orderListQuerySchema, { limit: '10', foo: 'bar' })
  })

  it('отклоняет неизвестный параметр userId', () => {
    expectFail(orderListQuerySchema, { userId: OTHER_UUID })
  })

  it('принимает пагинацию и status одновременно', () => {
    const data = expectOk(orderListQuerySchema, {
      limit: '100',
      offset: '9999999',
      status: 'SHIPPED',
    })
    expect(data).toEqual({ limit: 100, offset: 9999999, status: 'SHIPPED' })
  })
})

describe('idempotencyKeySchema', () => {
  it('принимает ключ вида order-12345678', () => {
    expect(expectOk(idempotencyKeySchema, 'order-12345678')).toBe('order-12345678')
  })

  it('принимает ключ минимальной длины 8', () => {
    expect(expectOk(idempotencyKeySchema, 'abcd1234')).toBe('abcd1234')
  })

  it('принимает ключ максимальной длины 128', () => {
    const value = 'a'.repeat(128)
    expect(expectOk(idempotencyKeySchema, value)).toBe(value)
  })

  it('принимает ключ с разрешёнными символами', () => {
    const value = 'abc._~+/=-123'
    expect(expectOk(idempotencyKeySchema, value)).toBe(value)
  })

  it('отклоняет ключ длиной 7', () => {
    expectFail(idempotencyKeySchema, 'abcd123')
  })

  it('отклоняет ключ длиной 129', () => {
    expectFail(idempotencyKeySchema, 'a'.repeat(129))
  })

  it.each(['bad key', 'semi;colon', 'кириллица', 'a b c d e f'])(
    'отклоняет ключ %j',
    (value) => {
      expectFail(idempotencyKeySchema, value)
    },
  )

  it('отклоняет пустую строку', () => {
    expectFail(idempotencyKeySchema, '')
  })

  it('отклоняет число', () => {
    expectFail(idempotencyKeySchema, 12345678)
  })

  it('отклоняет undefined', () => {
    expectFail(idempotencyKeySchema, undefined)
  })

  it('отклоняет null', () => {
    expectFail(idempotencyKeySchema, null)
  })
})
