import { randomUUID } from 'node:crypto'

import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env['DATABASE_URL'] ??=
  'postgresql://store:store_dev_password@127.0.0.1:5433/online_store?schema=public'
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

const PASSWORD = 'password123'
const INVALID_PRODUCT_PREFIX = `INVALID-${runId}`

interface TestSession {
  agent: ReturnType<typeof request.agent>
  token: string
  userId: string
  email: string
}

async function csrfToken(agent: ReturnType<typeof request.agent>): Promise<string> {
  const response = await agent.get('/api/v1/auth/csrf')
  expect(response.status).toBe(200)
  return response.body.data.csrfToken as string
}

async function registerUser(label: string): Promise<TestSession> {
  const agent = request.agent(app)
  const token = await csrfToken(agent)
  const email = `admin-validation-${runId}-${label}@example.test`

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

async function readUserRole(userId: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true },
  })

  return user.role
}

async function readProduct(productId: string) {
  return prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { name: true, price: true, stock: true, isActive: true },
  })
}

async function readOrderStatus(orderId: string): Promise<string> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { status: true },
  })

  return order.status
}

/**
 * Контракт ошибки валидации: единый конверт, requestId в meta и заголовке,
 * отсутствие внутренних деталей (stack, SQL, хеш пароля).
 */
function expectValidationError(response: request.Response): void {
  expect(response.status).toBe(422)
  expect(response.body.success).toBe(false)
  expect(response.body.data).toBeNull()
  expect(response.body.error.code).toBe('VALIDATION_ERROR')
  expect(typeof response.body.error.message).toBe('string')
  expect(typeof response.body.meta.requestId).toBe('string')
  expect((response.body.meta.requestId as string).length).toBeGreaterThan(0)
  expect(response.headers['x-request-id']).toBe(response.body.meta.requestId)

  const serialized = JSON.stringify(response.body)
  expect(serialized).not.toContain('stack')
  expect(serialized).not.toContain('$argon2')
  expect(serialized).not.toContain('SELECT ')
  expect(serialized).not.toContain('INSERT INTO')
  // Имя отклонённого поля (passwordHash) может быть в details; значение хеша — нет.
}

function expectNotFound(response: request.Response): void {
  expect(response.status).toBe(404)
  expect(response.body.success).toBe(false)
  expect(response.body.error.code).toBe('NOT_FOUND')
}

function expectUnauthenticated(response: request.Response): void {
  expect(response.status).toBe(401)
  expect(response.body.success).toBe(false)
  expect(response.body.error.code).toBe('UNAUTHENTICATED')
}

function expectForbidden(response: request.Response): void {
  expect(response.status).toBe(403)
  expect(response.body.success).toBe(false)
  expect(response.body.error.code).toBe('FORBIDDEN')
}

let orderSequence = 0

async function createOrder(session: TestSession, productId: string): Promise<string> {
  const added = await session.agent
    .post('/api/v1/cart/items')
    .set('X-CSRF-Token', session.token)
    .send({ productId, quantity: 1 })

  expect(added.status).toBe(200)

  orderSequence += 1
  const response = await session.agent
    .post('/api/v1/orders')
    .set('X-CSRF-Token', session.token)
    .set('Idempotency-Key', `admin-validation-${runId}-${orderSequence}`)

  expect(response.status).toBe(201)
  return response.body.data.order.id as string
}

async function createProductDirect(input: {
  name: string
  price: string
  stock: number
}): Promise<string> {
  const product = await prisma.product.create({
    data: { name: `${input.name} ${runId}`, price: input.price, stock: input.stock },
    select: { id: true },
  })

  productIds.push(product.id)
  return product.id
}

let user: TestSession
let admin: TestSession
let target: TestSession
let secondUser: TestSession
let shopper: TestSession

let catalogProductId: string
let orderToPayId: string
let pendingOrderId: string

beforeAll(async () => {
  user = await registerUser('user')
  target = await registerUser('target')
  secondUser = await registerUser('second-user')
  shopper = await registerUser('shopper')
  admin = await registerUser('admin')

  await setRole(admin.userId, 'ADMIN')

  catalogProductId = await createProductDirect({ name: 'Каталог', price: '25.00', stock: 50 })

  orderToPayId = await createOrder(user, catalogProductId)
  pendingOrderId = await createOrder(user, catalogProductId)
})

afterAll(async () => {
  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
    await prisma.order.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.idempotencyKey.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.cartItem.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }

  const leftoverProducts = await prisma.product.findMany({
    where: {
      OR: [
        { id: { in: productIds } },
        { name: { startsWith: INVALID_PRODUCT_PREFIX } },
        { name: { startsWith: `USER-${runId}` } },
      ],
    },
    select: { id: true },
  })

  if (leftoverProducts.length > 0) {
    await prisma.product.deleteMany({ where: { id: { in: leftoverProducts.map((row) => row.id) } } })
  }

  await prisma.$disconnect()
})

describe('GET /api/v1/admin/stats', () => {
  it('без авторизации отдаёт 401', async () => {
    expectUnauthenticated(await request(app).get('/api/v1/admin/stats'))
  })

  it('USER получает 403', async () => {
    expectForbidden(await user.agent.get('/api/v1/admin/stats'))
  })

  it('ADMIN получает 200 и объект статистики', async () => {
    const response = await admin.agent.get('/api/v1/admin/stats')

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(typeof response.body.data.stats.usersCount).toBe('number')
    expect(typeof response.body.data.stats.revenue).toBe('string')
  })
})

describe('GET /api/v1/admin/users', () => {
  it('без авторизации отдаёт 401, USER — 403, ADMIN — 200', async () => {
    expectUnauthenticated(await request(app).get('/api/v1/admin/users'))
    expectForbidden(await user.agent.get('/api/v1/admin/users'))

    const response = await admin.agent.get('/api/v1/admin/users?limit=5&offset=0')
    expect(response.status).toBe(200)
    expect(Array.isArray(response.body.data.items)).toBe(true)
    expect(typeof response.body.data.total).toBe('number')
    expect(response.body.meta.pagination.limit).toBe(5)
  })

  it('отклоняет невалидную пагинацию и неизвестный параметр', async () => {
    expectValidationError(await admin.agent.get('/api/v1/admin/users').query({ limit: 101 }))
    expectValidationError(await admin.agent.get('/api/v1/admin/users').query({ offset: -1 }))
    expectValidationError(await admin.agent.get('/api/v1/admin/users').query({ unknown: 1 }))
  })

  it('отклоняет пустой поисковый запрос', async () => {
    expectValidationError(await admin.agent.get('/api/v1/admin/users').query({ q: '' }))
    expectValidationError(await admin.agent.get('/api/v1/admin/users').query({ q: '   ' }))
  })
})

describe('PATCH /api/v1/admin/users/:id/role', () => {
  it('без авторизации отдаёт 401, USER — 403', async () => {
    const anonymous = request.agent(app)
    const anonymousToken = await csrfToken(anonymous)

    expectUnauthenticated(
      await anonymous
        .patch(`/api/v1/admin/users/${target.userId}/role`)
        .set('X-CSRF-Token', anonymousToken)
        .send({ role: 'ADMIN' }),
    )
    expectForbidden(
      await user.agent
        .patch(`/api/v1/admin/users/${target.userId}/role`)
        .set('X-CSRF-Token', user.token)
        .send({ role: 'ADMIN' }),
    )
    expect(await readUserRole(target.userId)).toBe('USER')
  })

  it('ADMIN повышает USER до ADMIN', async () => {
    const response = await admin.agent
      .patch(`/api/v1/admin/users/${target.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN' })

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(response.body.data.user.role).toBe('ADMIN')
    expect(await readUserRole(target.userId)).toBe('ADMIN')
  })

  it('отклоняет отсутствие role, неизвестную роль, лишнее поле и невалидный id', async () => {
    const missingRole = await admin.agent
      .patch(`/api/v1/admin/users/${secondUser.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({})

    const superuser = await admin.agent
      .patch(`/api/v1/admin/users/${secondUser.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'SUPERUSER' })

    const extraField = await admin.agent
      .patch(`/api/v1/admin/users/${secondUser.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN', isBlocked: true })

    const badId = await admin.agent
      .patch('/api/v1/admin/users/not-a-uuid/role')
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN' })

    for (const response of [missingRole, superuser, extraField, badId]) {
      expectValidationError(response)
    }

    expect(await readUserRole(secondUser.userId)).toBe('USER')
  })

  it('отдаёт 404 на несуществующий пользователь', async () => {
    const response = await admin.agent
      .patch(`/api/v1/admin/users/${randomUUID()}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN' })

    expectNotFound(response)
    expect(await readUserRole(secondUser.userId)).toBe('USER')
  })
})

describe('GET /api/v1/admin/orders', () => {
  it('без авторизации отдаёт 401, USER — 403, ADMIN — 200', async () => {
    expectUnauthenticated(await request(app).get('/api/v1/admin/orders'))
    expectForbidden(await user.agent.get('/api/v1/admin/orders'))

    const response = await admin.agent.get('/api/v1/admin/orders?limit=5&offset=0')
    expect(response.status).toBe(200)
    expect(Array.isArray(response.body.data.items)).toBe(true)
  })

  it('отклоняет неизвестный статус и limit=101', async () => {
    expectValidationError(await admin.agent.get('/api/v1/admin/orders').query({ status: 'BAD' }))
    expectValidationError(await admin.agent.get('/api/v1/admin/orders').query({ limit: 101 }))
  })
})

describe('GET /api/v1/admin/orders/:id', () => {
  it('ADMIN получает 200 на существующем заказе', async () => {
    const response = await admin.agent.get(`/api/v1/admin/orders/${orderToPayId}`)

    expect(response.status).toBe(200)
    expect(response.body.data.order.id).toBe(orderToPayId)
    expect(response.body.data.order.status).toBe('PENDING')
  })

  it('отдаёт 422 на невалидный id и 404 на неизвестный uuid', async () => {
    expectValidationError(await admin.agent.get('/api/v1/admin/orders/not-a-uuid'))
    expectNotFound(await admin.agent.get(`/api/v1/admin/orders/${randomUUID()}`))
  })
})

describe('PATCH /api/v1/admin/orders/:id/status', () => {
  it('переводит PENDING в PAID', async () => {
    const response = await admin.agent
      .patch(`/api/v1/admin/orders/${orderToPayId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID' })

    expect(response.status).toBe(200)
    expect(response.body.data.order.status).toBe('PAID')
    expect(await readOrderStatus(orderToPayId)).toBe('PAID')
  })

  it('отклоняет неизвестный статус, лишнее поле и невалидный id без изменения БД', async () => {
    const refunded = await admin.agent
      .patch(`/api/v1/admin/orders/${pendingOrderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'REFUNDED' })

    const extraField = await admin.agent
      .patch(`/api/v1/admin/orders/${pendingOrderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID', totalAmount: '0.01' })

    const badId = await admin.agent
      .patch('/api/v1/admin/orders/not-a-uuid/status')
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID' })

    for (const response of [refunded, extraField, badId]) {
      expectValidationError(response)
    }

    expect(await readOrderStatus(pendingOrderId)).toBe('PENDING')
  })

  it('запрещает переход PENDING→SHIPPED с кодом 409', async () => {
    const response = await admin.agent
      .patch(`/api/v1/admin/orders/${pendingOrderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'SHIPPED' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('INVALID_ORDER_STATUS')
    expect(await readOrderStatus(pendingOrderId)).toBe('PENDING')
  })
})

describe('POST /api/v1/admin/products', () => {
  it('ADMIN создаёт товар и получает 201', async () => {
    const name = `Созданный ${runId}`
    const response = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name, price: '10.00' })

    expect(response.status).toBe(201)
    expect(response.body.success).toBe(true)
    expect(response.body.data.product).toMatchObject({ name, price: '10.00', isActive: true })

    productIds.push(response.body.data.product.id as string)
    expect(await prisma.product.count({ where: { name } })).toBe(1)
  })

  it('отклоняет отсутствие name и price', async () => {
    const missingName = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ price: '10.00', stock: 1 })

    const missingPrice = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name: `${INVALID_PRODUCT_PREFIX}-no-price`, stock: 1 })

    expectValidationError(missingName)
    expectValidationError(missingPrice)
    expect(
      await prisma.product.count({ where: { name: `${INVALID_PRODUCT_PREFIX}-no-price` } }),
    ).toBe(0)
  })

  it('отклоняет некорректный stock: -1, 1_000_001, 1.5', async () => {
    for (const stock of [-1, 1_000_001, 1.5]) {
      const response = await admin.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', admin.token)
        .send({ name: `${INVALID_PRODUCT_PREFIX}-stock-${String(stock)}`, price: '10.00', stock })

      expectValidationError(response)
    }

    expect(
      await prisma.product.count({ where: { name: { startsWith: `${INVALID_PRODUCT_PREFIX}-stock` } } }),
    ).toBe(0)
  })

  it("отклоняет некорректную цену: '1.234', '-1', '1e3'", async () => {
    for (const price of ['1.234', '-1', '1e3']) {
      const response = await admin.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', admin.token)
        .send({ name: `${INVALID_PRODUCT_PREFIX}-price-${price}`, price, stock: 1 })

      expectValidationError(response)
    }

    expect(
      await prisma.product.count({ where: { name: { startsWith: `${INVALID_PRODUCT_PREFIX}-price` } } }),
    ).toBe(0)
  })

  it('отклоняет неизвестные поля id/createdAt/specs и __proto__', async () => {
    const requests = [
      admin.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', admin.token)
        .send({ name: `${INVALID_PRODUCT_PREFIX}-id`, price: '10.00', stock: 1, id: randomUUID() }),
      admin.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', admin.token)
        .send({
          name: `${INVALID_PRODUCT_PREFIX}-createdAt`,
          price: '10.00',
          stock: 1,
          createdAt: new Date().toISOString(),
        }),
      admin.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', admin.token)
        .send({
          name: `${INVALID_PRODUCT_PREFIX}-specs`,
          price: '10.00',
          stock: 1,
          specs: { color: 'red' },
        }),
    ]

    for (const pending of requests) {
      expectValidationError(await pending)
    }

    // __proto__ нельзя передать через литерал объекта — только сырым JSON.
    const proto = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .type('json')
      .send(
        '{"__proto__":{"polluted":true},"name":"' +
          `${INVALID_PRODUCT_PREFIX}-proto` +
          '","price":"10.00","stock":1}',
      )

    expectValidationError(proto)
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
    expect(
      await prisma.product.count({ where: { name: { startsWith: INVALID_PRODUCT_PREFIX } } }),
    ).toBe(0)
  })

  it('отклоняет небезопасные imageUrl: javascript:, data:, //host', async () => {
    for (const imageUrl of ['javascript:alert(1)', 'data:text/html,<script>', '//evil.example/x.png']) {
      const response = await admin.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', admin.token)
        .send({
          name: `${INVALID_PRODUCT_PREFIX}-image-${imageUrl.slice(0, 8)}`,
          price: '10.00',
          stock: 1,
          imageUrl,
        })

      expectValidationError(response)
    }

    expect(
      await prisma.product.count({ where: { name: { startsWith: `${INVALID_PRODUCT_PREFIX}-image` } } }),
    ).toBe(0)
  })
})

describe('PATCH /api/v1/admin/products/:id', () => {
  it('обновляет stock и не меняет БД при 422', async () => {
    const productId = await createProductDirect({ name: 'Обновление', price: '10.00', stock: 2 })

    const updated = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ stock: 5 })

    expect(updated.status).toBe(200)
    expect(updated.body.data.product.stock).toBe(5)
    expect((await readProduct(productId)).stock).toBe(5)

    const emptyBody = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({})

    const unknownField = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ stock: 9, unknownField: true })

    const negativeStock = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ stock: -1 })

    const badId = await admin.agent
      .patch('/api/v1/admin/products/not-a-uuid')
      .set('X-CSRF-Token', admin.token)
      .send({ stock: 1 })

    for (const response of [emptyBody, unknownField, negativeStock, badId]) {
      expectValidationError(response)
    }

    const stored = await readProduct(productId)
    expect(stored.stock).toBe(5)
    expect(stored.price.toFixed(2)).toBe('10.00')
  })
})

describe('DELETE /api/v1/admin/products/:id', () => {
  it('мягко удаляет товар и отклоняет невалидный id', async () => {
    const productId = await createProductDirect({ name: 'Удаление', price: '10.00', stock: 1 })

    const deleted = await admin.agent
      .delete(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)

    expect(deleted.status).toBe(200)
    expect(deleted.body.data.product.isActive).toBe(false)
    expect((await readProduct(productId)).isActive).toBe(false)

    expectValidationError(
      await admin.agent
        .delete('/api/v1/admin/products/not-a-uuid')
        .set('X-CSRF-Token', admin.token),
    )
  })
})

describe('Защищённые поля пользовательского API', () => {
  it('register отклоняет role/isAdmin/passwordHash/id/isBlocked/createdAt и не создаёт пользователя', async () => {
    const protectedFields: Record<string, unknown> = {
      role: 'ADMIN',
      isAdmin: true,
      passwordHash: 'forged-hash',
      id: randomUUID(),
      isBlocked: true,
      createdAt: new Date().toISOString(),
    }

    for (const [field, value] of Object.entries(protectedFields)) {
      const agent = request.agent(app)
      const token = await csrfToken(agent)
      const email = `admin-validation-${runId}-guard-${field.toLowerCase()}@example.test`

      const response = await agent
        .post('/api/v1/auth/register')
        .set('X-CSRF-Token', token)
        .send({ email, password: PASSWORD, [field]: value })

      expectValidationError(response)
      expect(await prisma.user.count({ where: { email } })).toBe(0)
    }
  })

  it('добавление в корзину отклоняет userId и price', async () => {
    for (const extra of [{ userId: randomUUID() }, { price: '0.01' }]) {
      const response = await secondUser.agent
        .post('/api/v1/cart/items')
        .set('X-CSRF-Token', secondUser.token)
        .send({ productId: catalogProductId, quantity: 1, ...extra })

      expectValidationError(response)
    }

    expect(await prisma.cartItem.count({ where: { userId: secondUser.userId } })).toBe(0)
  })

  it('checkout отклоняет totalAmount/price/status/userId и не создаёт заказ', async () => {
    const added = await shopper.agent
      .post('/api/v1/cart/items')
      .set('X-CSRF-Token', shopper.token)
      .send({ productId: catalogProductId, quantity: 1 })

    expect(added.status).toBe(200)

    const protectedBodies: Record<string, unknown>[] = [
      { totalAmount: '0.01' },
      { price: '0.01' },
      { status: 'PAID' },
      { userId: randomUUID() },
    ]

    for (const body of protectedBodies) {
      orderSequence += 1
      const response = await shopper.agent
        .post('/api/v1/orders')
        .set('X-CSRF-Token', shopper.token)
        .set('Idempotency-Key', `admin-validation-${runId}-${orderSequence}`)
        .send(body)

      expectValidationError(response)
    }

    expect(await prisma.order.count({ where: { userId: shopper.userId } })).toBe(0)
    expect(await prisma.idempotencyKey.count({ where: { userId: shopper.userId } })).toBe(0)
    expect(await prisma.cartItem.count({ where: { userId: shopper.userId } })).toBe(1)
  })
})

describe('USER не может выполнять административные мутации', () => {
  it('все мутации с валидным телом отдают 403 и не меняют БД', async () => {
    const productId = await createProductDirect({ name: 'Чужой', price: '10.00', stock: 3 })
    const forbiddenProductName = `USER-${runId}-product`

    const responses = [
      await user.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', user.token)
        .send({ name: forbiddenProductName, price: '10.00', stock: 1 }),
      await user.agent
        .patch(`/api/v1/admin/products/${productId}`)
        .set('X-CSRF-Token', user.token)
        .send({ stock: 999 }),
      await user.agent
        .delete(`/api/v1/admin/products/${productId}`)
        .set('X-CSRF-Token', user.token),
      await user.agent
        .patch(`/api/v1/admin/users/${secondUser.userId}/role`)
        .set('X-CSRF-Token', user.token)
        .send({ role: 'ADMIN' }),
      await user.agent
        .patch(`/api/v1/admin/orders/${pendingOrderId}/status`)
        .set('X-CSRF-Token', user.token)
        .send({ status: 'PAID' }),
    ]

    for (const response of responses) {
      expectForbidden(response)
    }

    expect(await prisma.product.count({ where: { name: forbiddenProductName } })).toBe(0)
    expect((await readProduct(productId)).stock).toBe(3)
    expect((await readProduct(productId)).isActive).toBe(true)
    expect(await readUserRole(secondUser.userId)).toBe('USER')
    expect(await readOrderStatus(pendingOrderId)).toBe('PENDING')
  })
})
