import { randomUUID } from 'node:crypto'

import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'

process.env['DATABASE_URL'] ??=
  'postgresql://store:store_dev_password@127.0.0.1:5433/online_store?schema=public'
process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['NODE_ENV'] ??= 'test'
process.env['COOKIE_SECURE'] ??= 'false'
process.env['RATE_LIMIT_ENABLED'] ??= 'false'

const { createApp } = await import('#/app')
const { prisma } = await import('#/database/prisma')
const { CART_MAX_ITEMS } = await import('#/services/cart.service')

const app = await createApp()

const runId = randomUUID().replace(/-/g, '').slice(0, 12)
const userIds: string[] = []
const orderIds: string[] = []

const PASSWORD = 'password123'

interface TestSession {
  agent: ReturnType<typeof request.agent>
  token: string
  userId: string
  email: string
}

async function registerUser(label: string): Promise<TestSession> {
  const agent = request.agent(app)
  const csrf = await agent.get('/api/v1/auth/csrf')
  const token = csrf.body.data.csrfToken as string
  const email = `security-business-${runId}-${label}@example.test`

  const response = await agent
    .post('/api/v1/auth/register')
    .set('X-CSRF-Token', token)
    .send({ email, password: PASSWORD })

  expect(response.status).toBe(201)

  const userId = response.body.data.user.id as string
  userIds.push(userId)

  return { agent, token, userId, email }
}

async function setRole(userId: string, role: 'USER' | 'ADMIN'): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { role } })
}

interface TestProduct {
  id: string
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
    select: { id: true, price: true, stock: true },
  })

  return { id: product.id, price: product.price.toFixed(2), stock: product.stock }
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

function cancel(session: TestSession, orderId: string): request.Test {
  return session.agent.post(`/api/v1/orders/${orderId}/cancel`).set('X-CSRF-Token', session.token)
}

async function readStock(productId: string): Promise<number> {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { stock: true },
  })

  return product.stock
}

async function readOrder(orderId: string) {
  return prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      totalAmount: true,
      items: { select: { productId: true, quantity: true, price: true } },
    },
  })
}

afterAll(async () => {
  if (orderIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { entityId: { in: orderIds } } })
  }

  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
    await prisma.idempotencyKey.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.cartItem.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.order.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }

  await prisma.product.deleteMany({ where: { name: { contains: runId } } })

  await prisma.$disconnect()
})

describe('Подмена цены и суммы при оформлении заказа', () => {
  it('отклоняет price/totalAmount/quantity в теле checkout, сумма считается на сервере', async () => {
    const session = await registerUser('tamper')
    const product = await createProduct({ name: 'Подмена цены', price: '100.00', stock: 5 })

    const added = await addToCart(session, product.id, 2)
    expect(added.status).toBe(200)

    const ordersBefore = await prisma.order.count({ where: { userId: session.userId } })
    const response = await checkout(session, `tamper-${runId}`).send({
      price: '0.01',
      totalAmount: '0.01',
      quantity: 0,
      items: [{ productId: product.id, quantity: 1, price: '0.01' }],
    })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect(await prisma.order.count({ where: { userId: session.userId } })).toBe(ordersBefore)
    expect(await readStock(product.id)).toBe(5)

    // Контрольный checkout без тела: сервер сам считает сумму из корзины.
    const valid = await checkout(session, `tamper-valid-${runId}`)
    expect(valid.status).toBe(201)

    const order = valid.body.data.order
    expect(order.totalAmount).toBe('200.00')
    expect(order.items).toHaveLength(1)
    expect(order.items[0]).toMatchObject({ productId: product.id, quantity: 2, price: '100.00' })

    const stored = await readOrder(order.id as string)
    orderIds.push(stored.id)

    expect(stored.totalAmount.toFixed(2)).toBe('200.00')
    expect(stored.items).toHaveLength(1)
    expect(stored.items[0]?.price.toFixed(2)).toBe('100.00')
    expect(stored.items[0]?.quantity).toBe(2)
    expect(await readStock(product.id)).toBe(3)
  })
})

describe('Количества и остатки корзины', () => {
  it('отклоняет нулевое и отрицательное количество — 422 без заказа', async () => {
    const session = await registerUser('quantity')
    const product = await createProduct({ name: 'Количество', price: '10.00', stock: 10 })

    const zero = await addToCart(session, product.id, 0)
    expect(zero.status).toBe(422)
    expect(zero.body.error.code).toBe('VALIDATION_ERROR')

    const negative = await addToCart(session, product.id, -5)
    expect(negative.status).toBe(422)
    expect(negative.body.error.code).toBe('VALIDATION_ERROR')

    const added = await addToCart(session, product.id, 2)
    expect(added.status).toBe(200)
    const itemId = added.body.data.cart.items[0].id as string

    const patchZero = await session.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', session.token)
      .send({ quantity: 0 })

    expect(patchZero.status).toBe(422)

    const patchNegative = await session.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', session.token)
      .send({ quantity: -1 })

    expect(patchNegative.status).toBe(422)

    // невалидные запросы не создали заказ и не изменили остаток
    expect(await prisma.order.count({ where: { userId: session.userId } })).toBe(0)
    expect(await readStock(product.id)).toBe(10)
  })

  it('не даёт положить в корзину больше остатка — 409 OUT_OF_STOCK', async () => {
    const session = await registerUser('stock')
    const scarce = await createProduct({ name: 'Остаток', price: '5.00', stock: 2 })

    const added = await addToCart(session, scarce.id, 1)
    expect(added.status).toBe(200)

    const overStock = await addToCart(session, scarce.id, 2)
    expect(overStock.status).toBe(409)
    expect(overStock.body.error.code).toBe('OUT_OF_STOCK')

    const cart = await session.agent.get('/api/v1/cart')
    expect(cart.body.data.cart.items[0].quantity).toBe(1)
    expect(await readStock(scarce.id)).toBe(2)
  })

  it('ограничивает общее число позиций корзины', async () => {
    const session = await registerUser('cart-size')

    const names = Array.from(
      { length: CART_MAX_ITEMS + 1 },
      (_, index) => `Лимит ${index} ${runId}`,
    )

    await prisma.product.createMany({
      data: names.map((name) => ({ name, price: '1.00', stock: 10 })),
    })

    const products = await prisma.product.findMany({
      where: {
        AND: [{ name: { startsWith: 'Лимит ' } }, { name: { contains: runId } }],
      },
      select: { id: true },
    })

    expect(products.length).toBe(CART_MAX_ITEMS + 1)

    await prisma.cartItem.createMany({
      data: products.slice(0, CART_MAX_ITEMS).map((product) => ({
        userId: session.userId,
        productId: product.id,
        quantity: 1,
      })),
    })

    const overflow = await addToCart(session, products[CART_MAX_ITEMS]!.id, 1)
    expect(overflow.status).toBe(409)
    expect(overflow.body.error.code).toBe('CONFLICT')

    expect(await prisma.cartItem.count({ where: { userId: session.userId } })).toBe(CART_MAX_ITEMS)
  })
})

describe('Конкурентное оформление и идемпотентность', () => {
  it('последняя единица: ровно один 201, второй 409 OUT_OF_STOCK', async () => {
    const first = await registerUser('race-first')
    const second = await registerUser('race-second')
    const product = await createProduct({ name: 'Последняя единица', price: '999.00', stock: 1 })

    expect((await addToCart(first, product.id, 1)).status).toBe(200)
    expect((await addToCart(second, product.id, 1)).status).toBe(200)

    const [left, right] = await Promise.all([
      checkout(first, `race-left-${runId}`),
      checkout(second, `race-right-${runId}`),
    ])

    const statuses = [left.status, right.status].sort((a, b) => a - b)
    expect(statuses).toEqual([201, 409])

    const failed = left.status === 409 ? left : right
    expect(failed.body.error.code).toBe('OUT_OF_STOCK')

    expect(await readStock(product.id)).toBe(0)

    const order = await prisma.order.findFirstOrThrow({
      where: { userId: { in: [first.userId, second.userId] } },
      select: { id: true },
    })
    orderIds.push(order.id)

    expect(
      await prisma.order.count({ where: { userId: { in: [first.userId, second.userId] } } }),
    ).toBe(1)
  })

  it('параллельный повтор с тем же Idempotency-Key даёт тот же заказ и одно списание', async () => {
    const session = await registerUser('idem-parallel')
    const product = await createProduct({ name: 'Идемпотентность', price: '30.00', stock: 10 })
    const key = `idem-parallel-${runId}`

    expect((await addToCart(session, product.id, 3)).status).toBe(200)

    const first = await checkout(session, key)
    const repeated = await checkout(session, key)
    const [left, right] = await Promise.all([first, repeated])

    expect([left.status, right.status].sort((a, b) => a - b)).toEqual([200, 201])
    expect(left.body.data.order.id).toBe(right.body.data.order.id)

    const orderId = left.body.data.order.id as string
    orderIds.push(orderId)

    expect(await prisma.order.count({ where: { userId: session.userId } })).toBe(1)
    expect(await prisma.idempotencyKey.count({ where: { userId: session.userId } })).toBe(1)
    expect(await readStock(product.id)).toBe(7)

    const third = await checkout(session, key)
    expect(third.status).toBe(200)
    expect(third.body.data.order.id).toBe(orderId)
    expect(await readStock(product.id)).toBe(7)
  })

  it('тот же ключ с другим содержимым корзины → 409 IDEMPOTENCY_CONFLICT', async () => {
    const session = await registerUser('idem-conflict')
    const first = await createProduct({ name: 'Первый', price: '7.00', stock: 10 })
    const second = await createProduct({ name: 'Второй', price: '5.00', stock: 10 })
    const key = `idem-conflict-${runId}`

    expect((await addToCart(session, first.id, 1)).status).toBe(200)

    const created = await checkout(session, key)
    expect(created.status).toBe(201)
    orderIds.push(created.body.data.order.id as string)

    expect((await addToCart(session, second.id, 2)).status).toBe(200)

    const conflict = await checkout(session, key)
    expect(conflict.status).toBe(409)
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_CONFLICT')

    expect(await prisma.order.count({ where: { userId: session.userId } })).toBe(1)
    expect(await readStock(second.id)).toBe(10)
    expect(await prisma.cartItem.count({ where: { userId: session.userId } })).toBe(1)
  })
})

describe('Статусы заказов', () => {
  it('запрещает недопустимые переходы через админ-API, статус в БД не меняется', async () => {
    const admin = await registerUser('status-admin')
    await setRole(admin.userId, 'ADMIN')

    const customer = await registerUser('status-customer')
    const product = await createProduct({ name: 'Статусы', price: '11.00', stock: 5 })

    expect((await addToCart(customer, product.id, 1)).status).toBe(200)

    const created = await checkout(customer, `status-${runId}`)
    expect(created.status).toBe(201)
    const orderId = created.body.data.order.id as string
    orderIds.push(orderId)

    const patchStatus = (status: string): request.Test =>
      admin.agent
        .patch(`/api/v1/admin/orders/${orderId}/status`)
        .set('X-CSRF-Token', admin.token)
        .send({ status })

    // PENDING → DELIVERED и PENDING → SHIPPED недопустимы (перескок через статус)
    const jumpToDelivered = await patchStatus('DELIVERED')
    expect(jumpToDelivered.status).toBe(409)
    expect(jumpToDelivered.body.error.code).toBe('INVALID_ORDER_STATUS')

    const jumpToShipped = await patchStatus('SHIPPED')
    expect(jumpToShipped.status).toBe(409)
    expect(jumpToShipped.body.error.code).toBe('INVALID_ORDER_STATUS')

    let stored = await readOrder(orderId)
    expect(stored.status).toBe('PENDING')

    const paid = await patchStatus('PAID')
    expect(paid.status).toBe(200)
    expect((await readOrder(orderId)).status).toBe('PAID')

    const backToPending = await patchStatus('PENDING')
    expect(backToPending.status).toBe(409)
    expect(backToPending.body.error.code).toBe('INVALID_ORDER_STATUS')

    const skipShipping = await patchStatus('DELIVERED')
    expect(skipShipping.status).toBe(409)
    expect(skipShipping.body.error.code).toBe('INVALID_ORDER_STATUS')

    stored = await readOrder(orderId)
    expect(stored.status).toBe('PAID')
    expect(await readStock(product.id)).toBe(4)
  })

  it('отмена возвращает остаток ровно один раз, в том числе при параллельных запросах', async () => {
    const session = await registerUser('cancel-once')
    const product = await createProduct({ name: 'Отмена', price: '45.00', stock: 6 })

    expect((await addToCart(session, product.id, 4)).status).toBe(200)

    const created = await checkout(session, `cancel-once-${runId}`)
    expect(created.status).toBe(201)
    const orderId = created.body.data.order.id as string
    orderIds.push(orderId)
    expect(await readStock(product.id)).toBe(2)

    const [left, right] = await Promise.all([cancel(session, orderId), cancel(session, orderId)])

    expect([left.status, right.status]).toEqual([200, 200])
    expect(left.body.data.order.status).toBe('CANCELLED')
    expect(right.body.data.order.status).toBe('CANCELLED')

    const repeated = await cancel(session, orderId)
    expect(repeated.status).toBe(200)

    expect(await readStock(product.id)).toBe(6)
    expect((await readOrder(orderId)).status).toBe('CANCELLED')
    expect(
      await prisma.auditLog.count({ where: { action: 'order.cancelled', entityId: orderId } }),
    ).toBe(1)
  })
})

describe('Отзыв сессий при смене роли', () => {
  it('аннулирует сессию цели и сохраняет сессию актора', async () => {
    const admin = await registerUser('revoke-admin')
    await setRole(admin.userId, 'ADMIN')

    const target = await registerUser('revoke-target')

    const targetBefore = await target.agent.get('/api/v1/auth/me')
    expect(targetBefore.status).toBe(200)

    const sessionsBefore = await prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM "session" WHERE sess->>'userId' = ${target.userId}
    `
    expect(sessionsBefore[0]?.count).toBe(1)

    const changed = await admin.agent
      .patch(`/api/v1/admin/users/${target.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN' })

    expect(changed.status).toBe(200)
    expect(changed.body.data.user.role).toBe('ADMIN')

    const sessionsAfter = await prisma.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM "session" WHERE sess->>'userId' = ${target.userId}
    `
    expect(sessionsAfter[0]?.count).toBe(0)

    const targetAfter = await target.agent.get('/api/v1/auth/me')
    expect(targetAfter.status).toBe(401)
    expect(targetAfter.body.error.code).toBe('UNAUTHENTICATED')

    const adminAfter = await admin.agent.get('/api/v1/auth/me')
    expect(adminAfter.status).toBe(200)
    expect(adminAfter.body.data.user.id).toBe(admin.userId)

    const relogin = request.agent(app)
    const csrfToken = (await relogin.get('/api/v1/auth/csrf')).body.data.csrfToken as string
    const login = await relogin
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: target.email, password: PASSWORD })

    expect(login.status).toBe(200)
    expect(login.body.data.user.role).toBe('ADMIN')
  })
})

describe('Инъекции и лимиты пагинации', () => {
  it('SQL-injection payload в поиске безопасен и не меняет данные', async () => {
    // Счётчики по всей таблице нестабильны: параллельные файлы тестов пишут в ту
    // же БД. Поэтому целостность проверяется по собственным маркер-записям.
    const session = await registerUser('injection')
    const sentinel = await createProduct({ name: 'Инъекция', price: '1.00', stock: 1 })

    const payloads = [`' OR 1=1--`, `'; DROP TABLE users; --`, `%' AND 1=1 --`]

    for (const payload of payloads) {
      const response = await request(app).get('/api/v1/products').query({ q: payload })

      expect(response.status).toBe(200)
      expect(Array.isArray(response.body.data.items)).toBe(true)
    }

    const product = await prisma.product.findUnique({ where: { id: sentinel.id } })
    expect(product).not.toBeNull()

    const user = await prisma.user.findUnique({ where: { id: session.userId } })
    expect(user).not.toBeNull()

    expect(await prisma.product.count({ where: { name: `Инъекция ${runId}` } })).toBe(1)

    const benign = await request(app).get('/api/v1/products').query({ q: `нет-такого-${runId}` })
    expect(benign.status).toBe(200)
    expect(benign.body.data.items).toHaveLength(0)
  })

  it('отклоняет limit=100000 и отрицательный offset — 422', async () => {
    const hugeLimit = await request(app).get('/api/v1/products').query({ limit: '100000' })
    expect(hugeLimit.status).toBe(422)
    expect(hugeLimit.body.error.code).toBe('VALIDATION_ERROR')

    const negativeOffset = await request(app).get('/api/v1/products').query({ offset: '-1' })
    expect(negativeOffset.status).toBe(422)

    const session = await registerUser('pagination')
    const ordersHugeLimit = await session.agent.get('/api/v1/orders').query({ limit: '100000' })
    expect(ordersHugeLimit.status).toBe(422)

    const ordersNegativeOffset = await session.agent.get('/api/v1/orders').query({ offset: '-5' })
    expect(ordersNegativeOffset.status).toBe(422)
  })
})
