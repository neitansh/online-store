import { randomUUID } from 'node:crypto'

import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env['DATABASE_URL'] ??=
  'postgresql://store:store_dev_password@127.0.0.1:5433/online_store?schema=public'
process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['NODE_ENV'] ??= 'test'
process.env['COOKIE_SECURE'] ??= 'false'
// Матрица авторизации делает десятки запросов подряд: лимиты здесь не проверяются.
process.env['RATE_LIMIT_ENABLED'] = 'false'

const { createApp } = await import('#/app')
const { prisma } = await import('#/database/prisma')
const { changeUserRole } = await import('#/services/admin.service')

const app = await createApp()

const runId = randomUUID().replace(/-/g, '').slice(0, 12)
const PREFIX = `security-authz-${runId}`
const PASSWORD = 'password123'
const METHOD_NOT_ALLOWED_OR_NOT_FOUND = [404, 405]

const userIds: string[] = []
const productIds: string[] = []

type Agent = ReturnType<typeof request.agent>

interface Session {
  agent: Agent
  token: string
  userId: string
  email: string
}

interface BatchSession {
  agent: Agent
  token: string
}

async function readCsrf(agent: Agent): Promise<string> {
  const response = await agent.get('/api/v1/auth/csrf')
  expect(response.status).toBe(200)

  return response.body.data.csrfToken as string
}

async function register(label: string): Promise<Session> {
  const agent = request.agent(app)
  const token = await readCsrf(agent)
  const email = `${PREFIX}-${label}@example.test`

  const response = await agent
    .post('/api/v1/auth/register')
    .set('X-CSRF-Token', token)
    .send({ email, password: PASSWORD })

  expect(response.status).toBe(201)

  const userId = response.body.data.user.id as string
  userIds.push(userId)

  return { agent, token, userId, email }
}

/** Новый вход тем же аккаунтом: нужен после отзыва сессий при смене роли. */
async function login(session: Session): Promise<Session> {
  const agent = request.agent(app)
  const token = await readCsrf(agent)

  const response = await agent
    .post('/api/v1/auth/login')
    .set('X-CSRF-Token', token)
    .send({ email: session.email, password: PASSWORD })

  expect(response.status).toBe(200)

  return { agent, token, userId: session.userId, email: session.email }
}

/**
 * Аноним с валидной CSRF-парой: иначе state-changing запросы отсекаются
 * CSRF-middleware (403) и до проверки авторизации дело не доходит.
 */
async function anonymousClient(): Promise<BatchSession> {
  const agent = request.agent(app)
  const token = await readCsrf(agent)

  return { agent, token }
}

async function createProduct(input: { name: string; price: string; stock: number }) {
  const product = await prisma.product.create({
    data: { name: `${PREFIX} ${input.name}`, price: input.price, stock: input.stock },
    select: { id: true, name: true, price: true, stock: true },
  })

  productIds.push(product.id)

  return product
}

function addToCart(session: BatchSession, productId: string, quantity: number): request.Test {
  return session.agent
    .post('/api/v1/cart/items')
    .set('X-CSRF-Token', session.token)
    .send({ productId, quantity })
}

function checkout(session: BatchSession, idempotencyKey: string): request.Test {
  return session.agent
    .post('/api/v1/orders')
    .set('X-CSRF-Token', session.token)
    .set('Idempotency-Key', idempotencyKey)
}

interface AdminCall {
  name: string
  method: 'get' | 'post' | 'patch' | 'delete'
  path: string
  body?: Record<string, unknown>
}

interface MatrixIds {
  orderId: string
  productId: string
  targetId: string
}

function adminCalls(ids: MatrixIds): AdminCall[] {
  return [
    { name: 'GET /admin/stats', method: 'get', path: '/api/v1/admin/stats' },
    { name: 'GET /admin/users', method: 'get', path: '/api/v1/admin/users' },
    { name: 'GET /admin/orders', method: 'get', path: '/api/v1/admin/orders' },
    {
      name: 'GET /admin/orders/:id',
      method: 'get',
      path: `/api/v1/admin/orders/${ids.orderId}`,
    },
    {
      name: 'PATCH /admin/orders/:id/status',
      method: 'patch',
      path: `/api/v1/admin/orders/${ids.orderId}/status`,
      body: { status: 'SHIPPED' },
    },
    {
      name: 'POST /admin/products',
      method: 'post',
      path: '/api/v1/admin/products',
      body: { name: `${PREFIX} эскалация`, price: '9.99', stock: 1 },
    },
    {
      name: 'PATCH /admin/products/:id',
      method: 'patch',
      path: `/api/v1/admin/products/${ids.productId}`,
      body: { stock: 0 },
    },
    {
      name: 'DELETE /admin/products/:id',
      method: 'delete',
      path: `/api/v1/admin/products/${ids.productId}`,
    },
    {
      name: 'PATCH /admin/users/:id/role',
      method: 'patch',
      path: `/api/v1/admin/users/${ids.targetId}/role`,
      body: { role: 'ADMIN' },
    },
  ]
}

function fire(session: BatchSession, call: AdminCall): request.Test {
  const test = session.agent[call.method](call.path).set('X-CSRF-Token', session.token)

  return call.body === undefined ? test : test.send(call.body)
}

async function readProduct(productId: string) {
  return prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: {
      name: true,
      price: true,
      stock: true,
      isActive: true,
      isFeatured: true,
      specs: true,
      createdAt: true,
    },
  })
}

async function readOrder(orderId: string) {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      userId: true,
      status: true,
      totalAmount: true,
      items: { select: { productId: true, quantity: true, price: true } },
    },
  })

  return {
    userId: order.userId,
    status: order.status,
    totalAmount: order.totalAmount.toFixed(2),
    items: order.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      price: item.price.toFixed(2),
    })),
  }
}

async function readCartItem(itemId: string) {
  return prisma.cartItem.findUnique({
    where: { id: itemId },
    select: { userId: true, quantity: true, productId: true },
  })
}

async function readRole(userId: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true },
  })

  return user.role
}

async function countSessions(userId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count FROM "session" WHERE sess->>'userId' = ${userId}
  `

  return rows[0]?.count ?? 0
}

let userA: Session
let userB: Session
let admin: Session
let promotionTarget: Session
let anonymous: BatchSession

let orderAId: string
let orderProduct: { id: string }
let matrixProduct: { id: string }
let altProduct: { id: string }
let cartItemAId: string

beforeAll(async () => {
  userA = await register('user-a')
  userB = await register('user-b')
  admin = await register('admin')
  promotionTarget = await register('promote-target')
  anonymous = await anonymousClient()

  await prisma.user.update({ where: { id: admin.userId }, data: { role: 'ADMIN' } })

  orderProduct = await createProduct({ name: 'заказной товар', price: '10.00', stock: 10 })
  matrixProduct = await createProduct({ name: 'матричный товар', price: '3.00', stock: 5 })
  altProduct = await createProduct({ name: 'товар для методов', price: '4.00', stock: 5 })

  const added = await addToCart(userA, orderProduct.id, 2)
  expect(added.status).toBe(200)

  const order = await checkout(userA, `matrix-order-${runId}`)
  expect(order.status).toBe(201)
  orderAId = order.body.data.order.id as string

  const cartProduct = await createProduct({ name: 'товар корзины', price: '5.00', stock: 10 })
  const cart = await addToCart(userA, cartProduct.id, 3)
  expect(cart.status).toBe(200)

  const item = await prisma.cartItem.findFirstOrThrow({
    where: { userId: userA.userId, productId: cartProduct.id },
    select: { id: true },
  })
  cartItemAId = item.id
})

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

describe('Административные эндпоинты: function-level доступ', () => {
  it('аноним получает 401 на каждом административном маршруте', async () => {
    const calls = adminCalls({
      orderId: orderAId,
      productId: matrixProduct.id,
      targetId: promotionTarget.userId,
    })

    for (const call of calls) {
      const response = await fire(anonymous, call)

      expect(response.status, call.name).toBe(401)
      expect(response.body.error.code, call.name).toBe('UNAUTHENTICATED')
      expect(response.body.data, call.name).toBeNull()
    }

    // Ни одна попытка не изменила состояние.
    expect((await readOrder(orderAId)).status).toBe('PENDING')
    expect((await readProduct(matrixProduct.id)).stock).toBe(5)
    expect(await readRole(promotionTarget.userId)).toBe('USER')
    expect(await prisma.product.count({ where: { name: `${PREFIX} эскалация` } })).toBe(0)
  })

  it('USER получает 403 на каждом административном маршруте, данные не меняются', async () => {
    const calls = adminCalls({
      orderId: orderAId,
      productId: matrixProduct.id,
      targetId: promotionTarget.userId,
    })

    for (const call of calls) {
      const response = await fire(userA, call)

      expect(response.status, call.name).toBe(403)
      expect(response.body.error.code, call.name).toBe('FORBIDDEN')
    }

    expect((await readOrder(orderAId)).status).toBe('PENDING')
    expect((await readProduct(matrixProduct.id)).stock).toBe(5)
    expect((await readProduct(matrixProduct.id)).isActive).toBe(true)
    expect(await readRole(promotionTarget.userId)).toBe('USER')
    expect(await prisma.product.count({ where: { name: `${PREFIX} эскалация` } })).toBe(0)
    expect(await prisma.auditLog.count({ where: { actorId: userA.userId } })).toBe(0)
  })

  it('ADMIN выполняет операции: чтение, статусы, товары, роли', async () => {
    const stats = await admin.agent.get('/api/v1/admin/stats')
    expect(stats.status).toBe(200)

    const users = await admin.agent.get('/api/v1/admin/users?limit=5&offset=0')
    expect(users.status).toBe(200)
    expect(Array.isArray(users.body.data.items)).toBe(true)

    const orders = await admin.agent.get('/api/v1/admin/orders?limit=5&offset=0')
    expect(orders.status).toBe(200)

    const detail = await admin.agent.get(`/api/v1/admin/orders/${orderAId}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.order.id).toBe(orderAId)

    // Статус меняется у отдельного заказа: заказ userA нужен ниже
    // для проверки чужого доступа в исходном статусе.
    const statusProduct = await createProduct({
      name: 'товар смены статуса',
      price: '20.00',
      stock: 5,
    })
    const added = await addToCart(userB, statusProduct.id, 1)
    expect(added.status).toBe(200)

    const statusOrder = await checkout(userB, `admin-status-${runId}`)
    expect(statusOrder.status).toBe(201)
    const statusOrderId = statusOrder.body.data.order.id as string

    const paid = await admin.agent
      .patch(`/api/v1/admin/orders/${statusOrderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID' })
    expect(paid.status).toBe(200)
    expect((await readOrder(statusOrderId)).status).toBe('PAID')

    const created = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name: `${PREFIX} админский товар`, price: '15.00', stock: 1 })

    expect(created.status).toBe(201)
    const createdId = created.body.data.product.id as string
    productIds.push(createdId)
    expect(await prisma.product.count({ where: { id: createdId } })).toBe(1)

    const patched = await admin.agent
      .patch(`/api/v1/admin/products/${matrixProduct.id}`)
      .set('X-CSRF-Token', admin.token)
      .send({ stock: 4 })
    expect(patched.status).toBe(200)
    expect((await readProduct(matrixProduct.id)).stock).toBe(4)

    const deleted = await admin.agent
      .delete(`/api/v1/admin/products/${matrixProduct.id}`)
      .set('X-CSRF-Token', admin.token)
    expect(deleted.status).toBe(200)
    expect((await readProduct(matrixProduct.id)).isActive).toBe(false)
  })

  it('ADMIN назначает и снимает роль, сессии цели отзываются', async () => {
    const promoted = await admin.agent
      .patch(`/api/v1/admin/users/${promotionTarget.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN' })

    expect(promoted.status).toBe(200)
    expect(await readRole(promotionTarget.userId)).toBe('ADMIN')

    // Смена роли инвалидирует выданные сессии цели: новая роль не должна
    // доставаться старой сессии без повторного входа.
    expect(await countSessions(promotionTarget.userId)).toBe(0)
    expect((await promotionTarget.agent.get('/api/v1/admin/stats')).status).toBe(401)

    const reloggedTarget = await login(promotionTarget)
    const targetStats = await reloggedTarget.agent.get('/api/v1/admin/stats')
    expect(targetStats.status).toBe(200)

    const demoted = await admin.agent
      .patch(`/api/v1/admin/users/${promotionTarget.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'USER' })

    expect(demoted.status).toBe(200)
    expect(await readRole(promotionTarget.userId)).toBe('USER')
    expect(await countSessions(promotionTarget.userId)).toBe(0)

    const afterDemotion = await login(promotionTarget)
    expect((await afterDemotion.agent.get('/api/v1/admin/stats')).status).toBe(403)
  })
})

describe('Неподдерживаемые методы не выполняют операцию', () => {
  it('PUT/PATCH/DELETE вне объявленных методов дают 404/405 и не меняют данные', async () => {
    const stockBefore = (await readProduct(altProduct.id)).stock
    const productsBefore = await prisma.product.count({ where: { id: { in: productIds } } })

    const attempts = [
      await admin.agent.put('/api/v1/admin/stats').set('X-CSRF-Token', admin.token),
      await admin.agent.post('/api/v1/admin/stats').set('X-CSRF-Token', admin.token),
      await admin.agent
        .put(`/api/v1/admin/products/${altProduct.id}`)
        .set('X-CSRF-Token', admin.token)
        .send({ stock: 0 }),
      await admin.agent.delete('/api/v1/admin/products').set('X-CSRF-Token', admin.token),
      await admin.agent
        .put(`/api/v1/admin/users/${promotionTarget.userId}/role`)
        .set('X-CSRF-Token', admin.token)
        .send({ role: 'ADMIN' }),
      await admin.agent
        .patch(`/api/v1/admin/orders/${orderAId}`)
        .set('X-CSRF-Token', admin.token)
        .send({ status: 'CANCELLED' }),
      await admin.agent
        .delete(`/api/v1/admin/users/${promotionTarget.userId}`)
        .set('X-CSRF-Token', admin.token),
      await userB.agent.put('/api/v1/orders').set('X-CSRF-Token', userB.token),
      await userB.agent.patch('/api/v1/cart').set('X-CSRF-Token', userB.token).send({ items: [] }),
      await userB.agent.delete('/api/v1/cart/items').set('X-CSRF-Token', userB.token),
      await userB.agent.put('/api/v1/profile').set('X-CSRF-Token', userB.token),
    ]

    for (const response of attempts) {
      expect(METHOD_NOT_ALLOWED_OR_NOT_FOUND).toContain(response.status)
    }

    expect((await readProduct(altProduct.id)).stock).toBe(stockBefore)
    expect((await readProduct(altProduct.id)).isActive).toBe(true)
    expect(await prisma.product.count({ where: { id: { in: productIds } } })).toBe(productsBefore)
    expect(await readRole(promotionTarget.userId)).toBe('USER')
    expect(await prisma.user.count({ where: { id: promotionTarget.userId } })).toBe(1)
    expect((await readOrder(orderAId)).status).toBe('PENDING')
  })
})

describe('Заказы: object-level доступ (BOLA/IDOR)', () => {
  it('USER B не читает и не отменяет заказ USER A', async () => {
    const before = await readOrder(orderAId)
    const auditBefore = await prisma.auditLog.count({ where: { entityId: orderAId } })
    const stockBefore = (await readProduct(orderProduct.id)).stock

    const read = await userB.agent.get(`/api/v1/orders/${orderAId}`)
    expect(read.status).toBe(404)
    expect(read.body.error.code).toBe('NOT_FOUND')

    const cancel = await userB.agent
      .post(`/api/v1/orders/${orderAId}/cancel`)
      .set('X-CSRF-Token', userB.token)
    expect(cancel.status).toBe(404)
    expect(cancel.body.error.code).toBe('NOT_FOUND')

    expect(await readOrder(orderAId)).toEqual(before)
    expect((await readProduct(orderProduct.id)).stock).toBe(stockBefore)
    expect(await prisma.auditLog.count({ where: { entityId: orderAId } })).toBe(auditBefore)

    const list = await userB.agent.get('/api/v1/orders?limit=100&offset=0')
    expect(list.status).toBe(200)
    expect(list.body.data.items.map((item: { id: string }) => item.id)).not.toContain(orderAId)
  })

  it('USER A видит и отменяет собственный заказ, остаток возвращается один раз', async () => {
    const detail = await userA.agent.get(`/api/v1/orders/${orderAId}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.order.id).toBe(orderAId)

    const cancel = await userA.agent
      .post(`/api/v1/orders/${orderAId}/cancel`)
      .set('X-CSRF-Token', userA.token)

    expect(cancel.status).toBe(200)
    expect(cancel.body.data.order.status).toBe('CANCELLED')
    expect((await readOrder(orderAId)).status).toBe('CANCELLED')
    expect((await readProduct(orderProduct.id)).stock).toBe(10)
  })
})

describe('Корзина: object-level доступ (BOLA/IDOR)', () => {
  it('USER B не читает и не меняет корзину USER A', async () => {
    expect(await readCartItem(cartItemAId)).toMatchObject({
      userId: userA.userId,
      quantity: 3,
    })

    const cartB = await userB.agent.get('/api/v1/cart')
    expect(cartB.status).toBe(200)
    expect(cartB.body.data.cart.items).toHaveLength(0)

    const patch = await userB.agent
      .patch(`/api/v1/cart/items/${cartItemAId}`)
      .set('X-CSRF-Token', userB.token)
      .send({ quantity: 9 })

    expect(patch.status).toBe(404)
    expect(patch.body.error.code).toBe('NOT_FOUND')
    expect(await readCartItem(cartItemAId)).toMatchObject({
      userId: userA.userId,
      quantity: 3,
    })

    const remove = await userB.agent
      .delete(`/api/v1/cart/items/${cartItemAId}`)
      .set('X-CSRF-Token', userB.token)

    expect(remove.status).toBe(404)
    expect(await readCartItem(cartItemAId)).toMatchObject({
      userId: userA.userId,
      quantity: 3,
    })

    // Очистка корзины затрагивает только свою корзину.
    const clear = await userB.agent.delete('/api/v1/cart').set('X-CSRF-Token', userB.token)
    expect(clear.status).toBe(200)
    expect(await readCartItem(cartItemAId)).toMatchObject({ quantity: 3 })

    const cartA = await userA.agent.get('/api/v1/cart')
    expect(cartA.status).toBe(200)
    expect(cartA.body.data.cart.items).toHaveLength(1)
  })
})

describe('Подмена identity в query и body игнорируется', () => {
  it('profile и список заказов берут пользователя только из сессии', async () => {
    const profile = await userB.agent.get(`/api/v1/profile?userId=${userA.userId}`)
    expect(profile.status).toBe(200)
    expect(profile.body.data.user.id).toBe(userB.userId)

    // Строгая query-схема отклоняет неизвестный userId до бизнес-логики.
    const spoofed = await userB.agent.get(
      `/api/v1/orders?userId=${userA.userId}&limit=100&offset=0`,
    )
    expect(spoofed.status).toBe(422)
    expect(spoofed.body.error.code).toBe('VALIDATION_ERROR')

    const orders = await userB.agent.get('/api/v1/orders?limit=100&offset=0')
    expect(orders.status).toBe(200)

    const returnedIds = orders.body.data.items.map((item: { id: string }) => item.id)
    expect(returnedIds).not.toContain(orderAId)

    const ownOrders = await prisma.order.findMany({
      where: { userId: userB.userId },
      select: { id: true },
    })
    const ownIds = new Set(ownOrders.map((order) => order.id))
    for (const id of returnedIds) {
      expect(ownIds.has(id)).toBe(true)
    }
  })

  it('отклоняет price/totalAmount/status/userId в теле checkout', async () => {
    const product = await createProduct({ name: 'товар подмены', price: '12.00', stock: 10 })
    const added = await addToCart(userB, product.id, 2)
    expect(added.status).toBe(200)

    const ordersABefore = await prisma.order.count({ where: { userId: userA.userId } })
    const ordersBBefore = await prisma.order.count({ where: { userId: userB.userId } })

    const response = await userB.agent
      .post('/api/v1/orders')
      .set('X-CSRF-Token', userB.token)
      .set('Idempotency-Key', `spoof-${runId}`)
      .send({
        userId: userA.userId,
        status: 'DELIVERED',
        totalAmount: '0.01',
        price: '0.01',
        items: [{ productId: product.id, quantity: 1, price: '0.01' }],
      })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect(await prisma.order.count({ where: { userId: userA.userId } })).toBe(ordersABefore)
    expect(await prisma.order.count({ where: { userId: userB.userId } })).toBe(ordersBBefore)

    // Контрольный checkout без тела: сервер сам считает сумму.
    const valid = await checkout(userB, `spoof-valid-${runId}`)
    expect(valid.status).toBe(201)
    const orderId = valid.body.data.order.id as string
    expect(valid.body.data.order.totalAmount).toBe('24.00')

    // Пользователь не может менять статус заказа ни одним доступным маршрутом.
    const patchOrder = await userB.agent
      .patch(`/api/v1/orders/${orderId}`)
      .set('X-CSRF-Token', userB.token)
      .send({ status: 'CANCELLED' })
    expect(METHOD_NOT_ALLOWED_OR_NOT_FOUND).toContain(patchOrder.status)

    const patchStatus = await userB.agent
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('X-CSRF-Token', userB.token)
      .send({ status: 'CANCELLED' })
    expect(METHOD_NOT_ALLOWED_OR_NOT_FOUND).toContain(patchStatus.status)

    expect((await readOrder(orderId)).status).toBe('PENDING')
  })

  it('некорректный Idempotency-Key отклоняется до записи заказа', async () => {
    const product = await createProduct({ name: 'товар ключа', price: '6.00', stock: 5 })
    const added = await addToCart(userB, product.id, 1)
    expect(added.status).toBe(200)

    const stockBefore = (await readProduct(product.id)).stock
    const ordersBefore = await prisma.order.count({ where: { userId: userB.userId } })

    // Node не отправляет не-latin1 в заголовке, поэтому набор ограничен
    // символами, которые реально доходят до сервера.
    for (const key of [
      'bad key with spaces',
      'semi;colon-key',
      'pipe|key-value',
      'back\\slash-key',
      'tab\tkey-value',
    ]) {
      const response = await checkout(userB, key)

      expect(response.status, key).toBe(422)
      expect(response.body.error.code, key).toBe('VALIDATION_ERROR')
    }

    expect((await readProduct(product.id)).stock).toBe(stockBefore)
    expect(await prisma.order.count({ where: { userId: userB.userId } })).toBe(ordersBefore)
  })
})

describe('Mass assignment', () => {
  it('регистрация отклоняет role/id/passwordHash/isBlocked/createdAt', async () => {
    const client = await anonymousClient()
    const targetEmail = `${PREFIX}-mass-${randomUUID()}@example.test`

    const attempts = [
      { role: 'ADMIN' },
      { id: randomUUID() },
      { passwordHash: '$argon2id$fake' },
      { isBlocked: true },
      { createdAt: '2020-01-01T00:00:00.000Z' },
      { role: 'ADMIN', id: randomUUID(), isBlocked: true },
    ]

    for (const extra of attempts) {
      const response = await client.agent
        .post('/api/v1/auth/register')
        .set('X-CSRF-Token', client.token)
        .send({ email: targetEmail, password: PASSWORD, ...extra })

      expect(response.status, JSON.stringify(extra)).toBe(422)
      expect(response.body.error.code).toBe('VALIDATION_ERROR')
    }

    expect(await prisma.user.count({ where: { email: targetEmail } })).toBe(0)

    // Контрольный случай: обычная регистрация создаёт USER без служебных полей.
    const agent = request.agent(app)
    const token = await readCsrf(agent)
    const email = `${PREFIX}-mass-ok-${randomUUID()}@example.test`
    const created = await agent
      .post('/api/v1/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email, password: PASSWORD })

    expect(created.status).toBe(201)
    expect(created.body.data.user.passwordHash).toBeUndefined()
    expect(created.body.data.user.isBlocked).toBeUndefined()

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true, role: true },
    })
    userIds.push(stored.id)
    expect(stored.role).toBe('USER')
  })

  it('PATCH товара отклоняет служебные и неизвестные поля и не меняет запись', async () => {
    const before = await readProduct(altProduct.id)

    for (const field of ['id', 'createdAt', 'specs', 'updatedAt', 'orderItems']) {
      const response = await admin.agent
        .patch(`/api/v1/admin/products/${altProduct.id}`)
        .set('X-CSRF-Token', admin.token)
        .send({ isFeatured: true, [field]: field === 'id' ? randomUUID() : { polluted: true } })

      expect(response.status, field).toBe(422)
      expect(response.body.error.code, field).toBe('VALIDATION_ERROR')
    }

    // `__proto__` из JSON создаётся как собственное свойство и тоже отклоняется.
    const protoAttempt = await admin.agent
      .patch(`/api/v1/admin/products/${altProduct.id}`)
      .set('X-CSRF-Token', admin.token)
      .type('json')
      .send('{"isFeatured":true,"__proto__":{"polluted":true}}')

    expect(protoAttempt.status).toBe(422)
    expect(protoAttempt.body.error.code).toBe('VALIDATION_ERROR')

    expect(await readProduct(altProduct.id)).toEqual(before)
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
  })

  it('PATCH статуса заказа отклоняет лишние поля', async () => {
    const pending = await prisma.order.findFirstOrThrow({
      where: { userId: userB.userId, status: 'PENDING' },
      select: { id: true },
    })

    const response = await admin.agent
      .patch(`/api/v1/admin/orders/${pending.id}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID', totalAmount: '0.01', userId: userA.userId })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect((await readOrder(pending.id)).status).toBe('PENDING')
  })
})

describe('Эскалация роли администратора', () => {
  it('USER не может назначить ADMIN себе или другому пользователю', async () => {
    const self = await userA.agent
      .patch(`/api/v1/admin/users/${userA.userId}/role`)
      .set('X-CSRF-Token', userA.token)
      .send({ role: 'ADMIN' })

    expect(self.status).toBe(403)
    expect(self.body.error.code).toBe('FORBIDDEN')

    const other = await userA.agent
      .patch(`/api/v1/admin/users/${userB.userId}/role`)
      .set('X-CSRF-Token', userA.token)
      .send({ role: 'ADMIN' })

    expect(other.status).toBe(403)
    expect(await readRole(userA.userId)).toBe('USER')
    expect(await readRole(userB.userId)).toBe('USER')
  })

  it('ADMIN не может изменить собственную роль', async () => {
    const response = await admin.agent
      .patch(`/api/v1/admin/users/${admin.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'USER' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('CONFLICT')
    expect(await readRole(admin.userId)).toBe('ADMIN')
  })

  it('последнего ADMIN нельзя лишить роли', async () => {
    // Через HTTP инвариант недостижим: актор сам должен быть ADMIN, а смена
    // собственной роли запрещена раньше. Поэтому проверяем правило сервиса,
    // временно убрав прочих администраторов из БД.
    const others = await prisma.user.findMany({
      where: { role: 'ADMIN', id: { not: admin.userId } },
      select: { id: true },
    })
    const otherIds = others.map((user) => user.id)

    if (otherIds.length > 0) {
      await prisma.user.updateMany({ where: { id: { in: otherIds } }, data: { role: 'USER' } })
    }

    try {
      expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1)

      await expect(changeUserRole(userA.userId, admin.userId, 'USER')).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
      })

      expect(await readRole(admin.userId)).toBe('ADMIN')
    } finally {
      if (otherIds.length > 0) {
        await prisma.user.updateMany({ where: { id: { in: otherIds } }, data: { role: 'ADMIN' } })
      }
    }
  })
})

describe('Схемы: строгая валидация входа', () => {
  it('imageUrl принимает http(s) URL и корне-относительный путь', async () => {
    const { adminProductCreateSchema } = await import('#/models/schemas')

    const base = { name: 'Товар', price: '1.00' }
    const accepted = [
      '/products/catalog/01-vector-1.webp',
      'https://cdn.example.com/img/a.png',
      'http://example.com/a.png?size=400#frag',
    ]

    for (const imageUrl of accepted) {
      expect(adminProductCreateSchema.safeParse({ ...base, imageUrl }).success, imageUrl).toBe(true)
    }

    expect(adminProductCreateSchema.safeParse({ ...base, imageUrl: null }).success).toBe(true)
    expect(adminProductCreateSchema.safeParse(base).success).toBe(true)
  })

  it('imageUrl отклоняет protocol-relative, javascript:, data: и credentials', async () => {
    const { adminProductCreateSchema } = await import('#/models/schemas')

    const rejected = [
      '//evil.example/x.webp',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://user:pass@cdn.example.com/a.png',
      'products/a.png',
      '   ',
      '/\\evil.example/x.webp',
    ]

    for (const imageUrl of rejected) {
      const result = adminProductCreateSchema.safeParse({ name: 'Товар', price: '1.00', imageUrl })
      expect(result.success, imageUrl).toBe(false)
    }
  })

  it('orderStatusSchema и adminProductUpdateSchema отклоняют лишние поля', async () => {
    const { adminProductUpdateSchema, orderStatusSchema } = await import('#/models/schemas')

    expect(orderStatusSchema.safeParse({ status: 'PAID' }).success).toBe(true)
    expect(
      orderStatusSchema.safeParse({ status: 'PAID', totalAmount: '0.01' }).success,
    ).toBe(false)

    expect(adminProductUpdateSchema.safeParse({ stock: 1 }).success).toBe(true)
    expect(adminProductUpdateSchema.safeParse({ stock: 1, specs: {} }).success).toBe(false)
    expect(adminProductUpdateSchema.safeParse({ id: randomUUID() }).success).toBe(false)
  })

  it('idempotencyKeySchema ограничивает charset', async () => {
    const { idempotencyKeySchema } = await import('#/models/schemas')

    expect(idempotencyKeySchema.safeParse(`order-${runId}`).success).toBe(true)
    expect(idempotencyKeySchema.safeParse('bad key').success).toBe(false)
    expect(idempotencyKeySchema.safeParse('semi;colon').success).toBe(false)
  })
})
