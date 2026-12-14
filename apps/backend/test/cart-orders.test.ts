import { randomUUID } from 'node:crypto'

import pg from 'pg'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'

process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['NODE_ENV'] ??= 'test'
process.env['COOKIE_SECURE'] ??= 'false'
process.env['RATE_LIMIT_ENABLED'] ??= 'false'

const { createApp } = await import('#/app')
const { prisma } = await import('#/database/prisma')

const app = await createApp()

const runId = randomUUID().replace(/-/g, '').slice(0, 12)
const userIds: string[] = []
const productIds: string[] = []

interface TestSession {
  agent: ReturnType<typeof request.agent>
  token: string
  userId: string
}

async function registerUser(label: string): Promise<TestSession> {
  const agent = request.agent(app)
  const csrf = await agent.get('/api/v1/auth/csrf')
  const token = csrf.body.data.csrfToken as string

  const response = await agent
    .post('/api/v1/auth/register')
    .set('X-CSRF-Token', token)
    .send({ email: `cart-orders-${runId}-${label}@example.test`, password: 'TestPassword-2026!' })

  expect(response.status).toBe(201)

  const userId = response.body.data.user.id as string
  userIds.push(userId)

  return { agent, token, userId }
}

interface TestProduct {
  id: string
  name: string
  price: string
  stock: number
}

async function createProduct(input: {
  name: string
  price: string
  stock: number
  isActive?: boolean
}): Promise<TestProduct> {
  const product = await prisma.product.create({
    data: {
      name: `${input.name} ${runId}`,
      price: input.price,
      stock: input.stock,
      isActive: input.isActive ?? true,
    },
    select: { id: true, name: true, price: true, stock: true },
  })

  productIds.push(product.id)

  return {
    id: product.id,
    name: product.name,
    price: product.price.toFixed(2),
    stock: product.stock,
  }
}

function addToCart(session: TestSession, productId: string, quantity: number): request.Test {
  return session.agent
    .post('/api/v1/cart/items')
    .set('X-CSRF-Token', session.token)
    .send({ productId, quantity })
}

function checkout(session: TestSession, idempotencyKey: string): request.Test {
  return session.agent
    .post('/api/v1/orders')
    .set('X-CSRF-Token', session.token)
    .set('Idempotency-Key', idempotencyKey)
}

async function readStock(productId: string): Promise<number> {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { stock: true },
  })

  return product.stock
}

async function waitForProductLockWait(timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND wait_event_type = 'Lock'
        AND query ILIKE '%FROM%products%'
        AND query ILIKE '%FOR UPDATE%'
    `

    if ((rows[0]?.count ?? 0) > 0) {
      return
    }

    await new Promise((resolve) => setTimeout(resolve, 25))
  }

  throw new Error('Checkout не дошёл до блокировки товара за отведённое время')
}

afterAll(async () => {
  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
    await prisma.order.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.idempotencyKey.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.cartItem.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }

  if (productIds.length > 0) {
    await prisma.product.deleteMany({ where: { id: { in: productIds } } })
  }

  await prisma.$disconnect()
})

describe('Корзина', () => {
  it('требует авторизации', async () => {
    const response = await request(app).get('/api/v1/cart')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('добавляет товар, увеличивает количество и пересчитывает сумму', async () => {
    const session = await registerUser('cart-add')
    const product = await createProduct({ name: 'Кружка', price: '19.50', stock: 10 })

    const empty = await session.agent.get('/api/v1/cart')
    expect(empty.status).toBe(200)
    expect(empty.body.data.cart).toEqual({ items: [], totalQuantity: 0, totalAmount: '0.00' })

    const added = await addToCart(session, product.id, 2)
    expect(added.status).toBe(200)
    expect(added.body.data.cart.items).toHaveLength(1)
    expect(added.body.data.cart.items[0]).toMatchObject({
      productId: product.id,
      name: product.name,
      price: '19.50',
      quantity: 2,
      stock: 10,
      lineTotal: '39.00',
    })
    expect(added.body.data.cart.totalQuantity).toBe(2)
    expect(added.body.data.cart.totalAmount).toBe('39.00')

    const repeated = await addToCart(session, product.id, 3)
    expect(repeated.status).toBe(200)
    expect(repeated.body.data.cart.items).toHaveLength(1)
    expect(repeated.body.data.cart.items[0].quantity).toBe(5)
    expect(repeated.body.data.cart.totalQuantity).toBe(5)
    expect(repeated.body.data.cart.totalAmount).toBe('97.50')
  })

  it('изменяет и удаляет позицию только текущего пользователя', async () => {
    const owner = await registerUser('cart-owner')
    const stranger = await registerUser('cart-stranger')
    const product = await createProduct({ name: 'Термос', price: '5.00', stock: 20 })

    const added = await addToCart(owner, product.id, 4)
    const itemId = added.body.data.cart.items[0].id as string

    const updated = await owner.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', owner.token)
      .send({ quantity: 1 })

    expect(updated.status).toBe(200)
    expect(updated.body.data.cart.items[0].quantity).toBe(1)
    expect(updated.body.data.cart.totalAmount).toBe('5.00')

    const foreignUpdate = await stranger.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', stranger.token)
      .send({ quantity: 2 })

    expect(foreignUpdate.status).toBe(404)
    expect(foreignUpdate.body.error.code).toBe('NOT_FOUND')

    const foreignDelete = await stranger.agent
      .delete(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', stranger.token)

    expect(foreignDelete.status).toBe(404)

    const removed = await owner.agent
      .delete(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', owner.token)

    expect(removed.status).toBe(200)
    expect(removed.body.data.cart.items).toHaveLength(0)

    const repeatedDelete = await owner.agent
      .delete(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', owner.token)

    expect(repeatedDelete.status).toBe(404)
  })

  it('очищает корзину', async () => {
    const session = await registerUser('cart-clear')
    const first = await createProduct({ name: 'Блокнот', price: '3.00', stock: 10 })
    const second = await createProduct({ name: 'Ручка', price: '1.50', stock: 10 })

    await addToCart(session, first.id, 1)
    await addToCart(session, second.id, 2)

    const cleared = await session.agent.delete('/api/v1/cart').set('X-CSRF-Token', session.token)

    expect(cleared.status).toBe(200)
    expect(cleared.body.data.cart).toEqual({ items: [], totalQuantity: 0, totalAmount: '0.00' })

    const cart = await session.agent.get('/api/v1/cart')
    expect(cart.body.data.cart.items).toHaveLength(0)
  })

  it('отклоняет неактивный товар, нехватку остатка и превышение лимита 99', async () => {
    const session = await registerUser('cart-limits')
    const hidden = await createProduct({
      name: 'Снят с продажи',
      price: '9.00',
      stock: 5,
      isActive: false,
    })
    const scarce = await createProduct({ name: 'Последний', price: '2.00', stock: 2 })
    const wide = await createProduct({ name: 'Опт', price: '0.10', stock: 500 })

    const hiddenResponse = await addToCart(session, hidden.id, 1)
    expect(hiddenResponse.status).toBe(404)
    expect(hiddenResponse.body.error.code).toBe('NOT_FOUND')

    const scarceResponse = await addToCart(session, scarce.id, 3)
    expect(scarceResponse.status).toBe(409)
    expect(scarceResponse.body.error.code).toBe('OUT_OF_STOCK')

    const maxed = await addToCart(session, wide.id, 99)
    expect(maxed.status).toBe(200)

    const overflow = await addToCart(session, wide.id, 1)
    expect(overflow.status).toBe(409)
    expect(overflow.body.error.code).toBe('CONFLICT')

    const invalidQuantity = await addToCart(session, wide.id, 0)
    expect(invalidQuantity.status).toBe(422)
    expect(invalidQuantity.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('Заказы', () => {
  it('оформляет заказ, фиксирует снимок, списывает остатки и очищает корзину', async () => {
    const session = await registerUser('order-create')
    const product = await createProduct({ name: 'Лампа', price: '10.00', stock: 5 })

    await addToCart(session, product.id, 2)

    const response = await checkout(session, `create-${runId}`)
    expect(response.status).toBe(201)

    const order = response.body.data.order
    expect(order.status).toBe('PENDING')
    expect(order.totalAmount).toBe('20.00')
    expect(order.itemCount).toBe(1)
    expect(order.items).toHaveLength(1)
    expect(order.items[0]).toMatchObject({
      productId: product.id,
      productNameSnapshot: product.name,
      quantity: 2,
      price: '10.00',
      lineTotal: '20.00',
    })

    expect(await readStock(product.id)).toBe(3)

    const cart = await session.agent.get('/api/v1/cart')
    expect(cart.body.data.cart.items).toHaveLength(0)

    const detail = await session.agent.get(`/api/v1/orders/${order.id}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.order.id).toBe(order.id)

    const list = await session.agent.get('/api/v1/orders?limit=10&offset=0')
    expect(list.status).toBe(200)
    expect(list.body.data.total).toBe(1)
    expect(list.body.data.limit).toBe(10)
    expect(list.body.data.offset).toBe(0)
    expect(list.body.data.items[0]).toMatchObject({ id: order.id, itemCount: 1 })
    expect(list.body.data.items[0].items).toBeUndefined()
  })

  it('возвращает пустую корзину с ошибкой CART_EMPTY', async () => {
    const session = await registerUser('order-empty')

    const response = await checkout(session, `empty-${runId}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('CART_EMPTY')
  })

  it('требует корректный Idempotency-Key', async () => {
    const session = await registerUser('order-key')
    const product = await createProduct({ name: 'Свеча', price: '4.00', stock: 5 })
    await addToCart(session, product.id, 1)

    const missing = await session.agent.post('/api/v1/orders').set('X-CSRF-Token', session.token)

    expect(missing.status).toBe(422)
    expect(missing.body.error.code).toBe('VALIDATION_ERROR')

    const tooShort = await checkout(session, 'short')
    expect(tooShort.status).toBe(422)
    expect(tooShort.body.error.code).toBe('VALIDATION_ERROR')

    // неудачные попытки не создают заказ и не списывают остаток
    expect(await readStock(product.id)).toBe(5)
  })

  it('повтор с тем же ключом возвращает тот же заказ без новых списаний', async () => {
    const session = await registerUser('order-idem')
    const product = await createProduct({ name: 'Плед', price: '25.00', stock: 4 })
    const key = `idem-${runId}`

    await addToCart(session, product.id, 3)

    const first = await checkout(session, key)
    expect(first.status).toBe(201)
    expect(await readStock(product.id)).toBe(1)

    const repeat = await checkout(session, key)
    expect(repeat.status).toBe(200)
    expect(repeat.body.data.order.id).toBe(first.body.data.order.id)
    expect(await readStock(product.id)).toBe(1)

    const count = await prisma.order.count({ where: { userId: session.userId } })
    expect(count).toBe(1)
  })

  it('другой состав корзины с тем же ключом → 409 IDEMPOTENCY_CONFLICT', async () => {
    const session = await registerUser('order-conflict')
    const first = await createProduct({ name: 'Чашка', price: '7.00', stock: 10 })
    const second = await createProduct({ name: 'Блюдце', price: '5.00', stock: 10 })
    const key = `conflict-${runId}`

    await addToCart(session, first.id, 1)
    const created = await checkout(session, key)
    expect(created.status).toBe(201)

    await addToCart(session, second.id, 2)

    const conflict = await checkout(session, key)
    expect(conflict.status).toBe(409)
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_CONFLICT')

    const count = await prisma.order.count({ where: { userId: session.userId } })
    expect(count).toBe(1)
    expect(await readStock(second.id)).toBe(10)
  })

  it('показывает и отменяет только собственные заказы', async () => {
    const owner = await registerUser('order-owner')
    const stranger = await registerUser('order-stranger')
    const product = await createProduct({ name: 'Стол', price: '100.00', stock: 5 })

    await addToCart(owner, product.id, 1)
    const created = await checkout(owner, `owner-${runId}`)
    expect(created.status).toBe(201)
    const orderId = created.body.data.order.id as string

    const foreignDetail = await stranger.agent.get(`/api/v1/orders/${orderId}`)
    expect(foreignDetail.status).toBe(404)
    expect(foreignDetail.body.error.code).toBe('NOT_FOUND')

    const foreignCancel = await stranger.agent
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('X-CSRF-Token', stranger.token)

    expect(foreignCancel.status).toBe(404)
    expect(await readStock(product.id)).toBe(4)

    const strangerList = await stranger.agent.get('/api/v1/orders')
    expect(strangerList.body.data.total).toBe(0)
  })

  it('отмена восстанавливает остатки ровно один раз', async () => {
    const session = await registerUser('order-cancel')
    const product = await createProduct({ name: 'Кресло', price: '50.00', stock: 4 })

    await addToCart(session, product.id, 3)
    const created = await checkout(session, `cancel-${runId}`)
    expect(created.status).toBe(201)
    const orderId = created.body.data.order.id as string
    expect(await readStock(product.id)).toBe(1)

    const cancelled = await session.agent
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('X-CSRF-Token', session.token)

    expect(cancelled.status).toBe(200)
    expect(cancelled.body.data.order.status).toBe('CANCELLED')
    expect(await readStock(product.id)).toBe(4)

    const repeated = await session.agent
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('X-CSRF-Token', session.token)

    expect(repeated.status).toBe(200)
    expect(repeated.body.data.order.status).toBe('CANCELLED')
    expect(await readStock(product.id)).toBe(4)

    const auditCount = await prisma.auditLog.count({
      where: { action: 'order.cancelled', entityId: orderId },
    })
    expect(auditCount).toBe(1)
  })

  it('отмена в финальном статусе → 409 INVALID_ORDER_STATUS', async () => {
    const session = await registerUser('order-shipped')
    const product = await createProduct({ name: 'Диван', price: '300.00', stock: 2 })

    await addToCart(session, product.id, 1)
    const created = await checkout(session, `shipped-${runId}`)
    const orderId = created.body.data.order.id as string

    await prisma.order.update({ where: { id: orderId }, data: { status: 'SHIPPED' } })

    const response = await session.agent
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('X-CSRF-Token', session.token)

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('INVALID_ORDER_STATUS')
    expect(await readStock(product.id)).toBe(1)
  })

  it('конкурентное оформление последней единицы: успех ровно у одного', async () => {
    const first = await registerUser('order-race-1')
    const second = await registerUser('order-race-2')
    const product = await createProduct({ name: 'Эксклюзив', price: '999.00', stock: 1 })

    await addToCart(first, product.id, 1)
    await addToCart(second, product.id, 1)

    const [left, right] = await Promise.all([
      checkout(first, `race-a-${runId}`),
      checkout(second, `race-b-${runId}`),
    ])

    const statuses = [left.status, right.status].sort((a, b) => a - b)
    expect(statuses).toEqual([201, 409])

    const failed = left.status === 409 ? left : right
    expect(failed.body.error.code).toBe('OUT_OF_STOCK')

    expect(await readStock(product.id)).toBe(0)

    const orders = await prisma.order.count({
      where: { userId: { in: [first.userId, second.userId] } },
    })
    expect(orders).toBe(1)
  })

  it('добавление новой позиции во время checkout не теряется и не попадает в старый заказ', async () => {
    const session = await registerUser('order-concurrent-add')
    const first = await createProduct({ name: 'Основной', price: '10.00', stock: 10 })
    const second = await createProduct({ name: 'Добавленный', price: '20.00', stock: 10 })
    await addToCart(session, first.id, 2)

    const blocker = new pg.Client({ connectionString: process.env['DATABASE_URL'] })
    await blocker.connect()
    await blocker.query('BEGIN')
    await blocker.query('SELECT id FROM products WHERE id = $1::uuid FOR UPDATE', [first.id])

    try {
      const checkoutPromise = Promise.resolve(checkout(session, `concurrent-add-${runId}`))
      await waitForProductLockWait()
      const addPromise = Promise.resolve(addToCart(session, second.id, 1))
      await new Promise((resolve) => setTimeout(resolve, 150))
      await blocker.query('COMMIT')

      const [checkoutResponse, addResponse] = await Promise.all([checkoutPromise, addPromise])
      expect(checkoutResponse.status).toBe(201)
      expect(addResponse.status).toBe(200)

      const order = checkoutResponse.body.data.order
      expect(order.items).toHaveLength(1)
      expect(order.items[0].productId).toBe(first.id)
      expect(order.items[0].quantity).toBe(2)

      const cart = await session.agent.get('/api/v1/cart')
      expect(cart.body.data.cart.items).toHaveLength(1)
      expect(cart.body.data.cart.items[0]).toMatchObject({ productId: second.id, quantity: 1 })
    } finally {
      await blocker.end().catch(() => undefined)
    }
  }, 15_000)

  it('изменение количества существующей позиции во время checkout не теряется молча', async () => {
    const session = await registerUser('order-concurrent-update')
    const product = await createProduct({ name: 'Количество', price: '15.00', stock: 10 })
    const added = await addToCart(session, product.id, 2)
    const itemId = added.body.data.cart.items[0].id as string

    const blocker = new pg.Client({ connectionString: process.env['DATABASE_URL'] })
    await blocker.connect()
    await blocker.query('BEGIN')
    await blocker.query('SELECT id FROM products WHERE id = $1::uuid FOR UPDATE', [product.id])

    try {
      const checkoutPromise = Promise.resolve(checkout(session, `concurrent-update-${runId}`))
      await waitForProductLockWait()
      const updatePromise = Promise.resolve(
        session.agent
          .patch(`/api/v1/cart/items/${itemId}`)
          .set('X-CSRF-Token', session.token)
          .send({ quantity: 1 }),
      )
      await new Promise((resolve) => setTimeout(resolve, 150))
      await blocker.query('COMMIT')

      const [checkoutResponse, updateResponse] = await Promise.all([checkoutPromise, updatePromise])
      expect(checkoutResponse.status).toBe(201)
      expect(checkoutResponse.body.data.order.items[0].quantity).toBe(2)
      // checkout удерживает блокировку пользователя, поэтому update выполняется после
      // очистки корзины и честно получает 404, а не теряет изменение молча.
      expect(updateResponse.status).toBe(404)
      expect(await readStock(product.id)).toBe(8)
    } finally {
      await blocker.end().catch(() => undefined)
    }
  }, 15_000)
})
