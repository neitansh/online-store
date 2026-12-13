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

const app = await createApp()

const runId = randomUUID().replace(/-/g, '').slice(0, 12)
const PASSWORD = 'validation-pass-123'

const userIds: string[] = []
const productIds: string[] = []

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** Поля, которые не должны попадать в ответ ни при какой ошибке. */
const FORBIDDEN_IN_RESPONSE = [
  'stack',
  'passwordHash',
  'password_hash',
  'node_modules',
  'SELECT ',
  'INSERT INTO',
  'UPDATE ',
  'DELETE FROM',
]

interface ApiFailureBody {
  success: boolean
  data: unknown
  error: { code: string; message: string; details: unknown } | null
  meta: { requestId: string; timestamp: string; pagination: unknown }
}

/**
 * Единый контракт отказа валидации: 422, конверт с VALIDATION_ERROR,
 * requestId в теле и заголовке, никаких внутренних деталей.
 */
function expectValidationFailure(response: request.Response, label = ''): void {
  expect(response.status, label).toBe(422)

  const body = response.body as ApiFailureBody

  expect(body.success, label).toBe(false)
  expect(body.data, label).toBeNull()
  expect(body.error, label).not.toBeNull()
  expect(body.error?.code, label).toBe('VALIDATION_ERROR')
  expect(typeof body.error?.message, label).toBe('string')
  expect((body.error?.message ?? '').length, label).toBeGreaterThan(0)
  expect(body.error?.details, label).not.toBeNull()
  expect(body.meta.requestId, label).toMatch(UUID_PATTERN)
  expect(response.headers['x-request-id'], label).toBe(body.meta.requestId)
  expect(body.meta.timestamp, label).toMatch(ISO_PATTERN)

  const serialized = JSON.stringify(body)

  for (const fragment of FORBIDDEN_IN_RESPONSE) {
    expect(serialized.includes(fragment), `${label}: ответ содержит «${fragment}»`).toBe(false)
  }
}

function uniqueEmail(label: string): string {
  return `validation-${runId}-${label}-${randomUUID().slice(0, 8)}@example.test`
}

async function csrfToken(agent: ReturnType<typeof request.agent>): Promise<string> {
  const response = await agent.get('/api/v1/auth/csrf')

  expect(response.status).toBe(200)
  expect(typeof response.body.data.csrfToken).toBe('string')

  return response.body.data.csrfToken as string
}

interface TestSession {
  agent: ReturnType<typeof request.agent>
  token: string
  userId: string
  email: string
}

async function registerSession(label: string): Promise<TestSession> {
  const agent = request.agent(app)
  const token = await csrfToken(agent)
  const email = uniqueEmail(label)

  const response = await agent
    .post('/api/v1/auth/register')
    .set('X-CSRF-Token', token)
    .send({ email, password: PASSWORD })

  expect(response.status, label).toBe(201)

  const userId = response.body.data.user.id as string
  userIds.push(userId)

  return { agent, token, userId, email }
}

interface TestProduct {
  id: string
  name: string
  price: string
  stock: number
}

async function createProduct(name: string, price: string, stock: number): Promise<TestProduct> {
  const product = await prisma.product.create({
    data: { name: `${name} ${runId}`, price, stock },
    select: { id: true, name: true, price: true, stock: true },
  })

  productIds.push(product.id)

  return { id: product.id, name: product.name, price: product.price.toFixed(2), stock: product.stock }
}

interface CartItemView {
  id: string
  productId: string
  name: string
  price: string
  quantity: number
  lineTotal: string
}

interface CartView {
  items: CartItemView[]
  totalQuantity: number
  totalAmount: string
}

async function readCart(session: TestSession): Promise<CartView> {
  const response = await session.agent.get('/api/v1/cart')

  expect(response.status).toBe(200)

  return response.body.data.cart as CartView
}

async function addToCart(
  session: TestSession,
  productId: string,
  quantity: number,
): Promise<request.Test> {
  return session.agent
    .post('/api/v1/cart/items')
    .set('X-CSRF-Token', session.token)
    .send({ productId, quantity })
}

async function checkout(session: TestSession, idempotencyKey: string): Promise<request.Test> {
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

async function countOrders(userId: string): Promise<number> {
  return prisma.order.count({ where: { userId } })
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

describe('POST /api/v1/auth/register', () => {
  it('создаёт пользователя на валидном теле', async () => {
    const agent = request.agent(app)
    const token = await csrfToken(agent)
    const email = uniqueEmail('register-ok')

    const response = await agent
      .post('/api/v1/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email, password: PASSWORD })

    expect(response.status).toBe(201)
    expect(response.body.success).toBe(true)
    expect(response.body.data.user.id).toMatch(UUID_PATTERN)
    expect(response.body.data.user.email).toBe(email)
    expect(response.body.data.user.passwordHash).toBeUndefined()

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email },
      select: { id: true, role: true },
    })

    userIds.push(stored.id)
    expect(stored.role).toBe('USER')
  })

  it('отклоняет невалидные тела и не создаёт пользователя', async () => {
    const agent = request.agent(app)
    const token = await csrfToken(agent)
    const email = uniqueEmail('register-bad')

    const cases: { label: string; body: Record<string, unknown> }[] = [
      { label: 'без password', body: { email } },
      { label: 'неизвестная роль', body: { email, password: PASSWORD, role: 'SUPERADMIN' } },
      { label: 'короткий пароль', body: { email, password: 'short' } },
      { label: 'длинный пароль', body: { email, password: 'a'.repeat(129) } },
    ]

    for (const testCase of cases) {
      const response = await agent
        .post('/api/v1/auth/register')
        .set('X-CSRF-Token', token)
        .send(testCase.body)

      expectValidationFailure(response, testCase.label)
    }

    expect(await prisma.user.count({ where: { email } })).toBe(0)
  })
})

describe('POST /api/v1/auth/login', () => {
  it('входит с корректными данными', async () => {
    const session = await registerSession('login-ok')
    const agent = request.agent(app)
    const token = await csrfToken(agent)

    const response = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: session.email, password: PASSWORD })

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(response.body.data.user.id).toBe(session.userId)
    expect(response.body.data.user.passwordHash).toBeUndefined()
  })

  it('отклоняет неизвестное поле и отсутствие password', async () => {
    const session = await registerSession('login-bad')
    const agent = request.agent(app)
    const token = await csrfToken(agent)

    const withUnknownField = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: session.email, password: PASSWORD, rememberMe: true })

    expectValidationFailure(withUnknownField, 'неизвестное поле')

    const withoutPassword = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: session.email })

    expectValidationFailure(withoutPassword, 'без password')
  })

  it('возвращает 401 на неверный пароль', async () => {
    const session = await registerSession('login-wrong')
    const agent = request.agent(app)
    const token = await csrfToken(agent)

    const response = await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: session.email, password: 'wrong-password-123' })

    expect(response.status).toBe(401)
    expect(response.body.success).toBe(false)
    expect(response.body.error.code).toBe('UNAUTHENTICATED')
  })
})

describe('POST /api/v1/auth/logout', () => {
  it('выходит без тела', async () => {
    const session = await registerSession('logout-ok')

    expect((await session.agent.get('/api/v1/auth/me')).status).toBe(200)

    const response = await session.agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', session.token)

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(response.body.data.success).toBe(true)

    const after = await session.agent.get('/api/v1/auth/me')
    expect(after.status).toBe(401)
  })

  it('отклоняет тело с неизвестным полем', async () => {
    const session = await registerSession('logout-body')

    const response = await session.agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', session.token)
      .send({ allDevices: true })

    expectValidationFailure(response, 'logout с полем')

    const me = await session.agent.get('/api/v1/auth/me')
    expect(me.status).toBe(200)
  })
})

describe('GET /api/v1/auth/me и /api/v1/profile', () => {
  it('требуют авторизации', async () => {
    for (const path of ['/api/v1/auth/me', '/api/v1/profile']) {
      const response = await request(app).get(path)

      expect(response.status, path).toBe(401)
      expect(response.body.error.code, path).toBe('UNAUTHENTICATED')
    }
  })

  it('возвращают пользователя сессии', async () => {
    const session = await registerSession('me-ok')

    for (const path of ['/api/v1/auth/me', '/api/v1/profile']) {
      const response = await session.agent.get(path)

      expect(response.status, path).toBe(200)
      expect(response.body.data.user.id, path).toBe(session.userId)
      expect(response.body.data.user.passwordHash, path).toBeUndefined()
    }
  })

  it('profile игнорирует чужой userId в query (query не валидируется)', async () => {
    const owner = await registerSession('profile-owner')
    const other = await registerSession('profile-other')

    const response = await owner.agent.get(`/api/v1/profile?userId=${other.userId}`)

    // Фактическое поведение: схема query у profile отсутствует, параметр
    // игнорируется, пользователь берётся только из сессии.
    expect(response.status).toBe(200)
    expect(response.body.data.user.id).toBe(owner.userId)
    expect(response.body.data.user.id).not.toBe(other.userId)
    expect(response.body.data.user.email).toBe(owner.email)
  })
})

describe('GET /api/v1/products', () => {
  it('отдаёт каталог и принимает граничную пагинацию', async () => {
    await createProduct('Каталог', '9.90', 5)

    const list = await request(app).get('/api/v1/products')
    expect(list.status).toBe(200)
    expect(list.body.success).toBe(true)
    expect(Array.isArray(list.body.data.items)).toBe(true)
    expect(list.body.meta.pagination.limit).toBe(20)
    expect(list.body.meta.pagination.page).toBe(1)

    const boundary = await request(app).get('/api/v1/products?limit=100&offset=0')
    expect(boundary.status).toBe(200)
    expect(boundary.body.meta.pagination.limit).toBe(100)
    expect(boundary.body.meta.pagination.page).toBe(1)
  })

  it('отклоняет некорректные фильтры', async () => {
    const queries = [
      'limit=101',
      'limit=0',
      'offset=-1',
      'sort=bad',
      'inStock=1',
      `userId=${randomUUID()}`,
    ]

    for (const query of queries) {
      const response = await request(app).get(`/api/v1/products?${query}`)

      expectValidationFailure(response, query)
    }
  })
})

describe('GET /api/v1/products/:id', () => {
  it('возвращает товар по uuid', async () => {
    const product = await createProduct('Товар по id', '15.00', 3)

    const response = await request(app).get(`/api/v1/products/${product.id}`)

    expect(response.status).toBe(200)
    expect(response.body.data.product.id).toBe(product.id)
    expect(response.body.data.product.price).toBe('15.00')
  })

  it('отклоняет невалидный id и отдаёт 404 для неизвестного uuid', async () => {
    for (const id of ['42', 'abc']) {
      const response = await request(app).get(`/api/v1/products/${id}`)

      expectValidationFailure(response, `products/${id}`)
    }

    const missing = await request(app).get(`/api/v1/products/${randomUUID()}`)

    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')
  })
})

describe('GET /api/v1/categories', () => {
  it('отдаёт список категорий', async () => {
    const response = await request(app).get('/api/v1/categories')

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
    expect(Array.isArray(response.body.data.items)).toBe(true)
  })
})

describe('Корзина: GET /api/v1/cart', () => {
  it('требует авторизации', async () => {
    const response = await request(app).get('/api/v1/cart')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('отдаёт пустую корзину авторизованному пользователю', async () => {
    const session = await registerSession('cart-get')

    const cart = await readCart(session)

    expect(cart).toEqual({ items: [], totalQuantity: 0, totalAmount: '0.00' })
  })
})

describe('POST /api/v1/cart/items', () => {
  it('добавляет товар и отклоняет некорректный ввод без изменения корзины', async () => {
    const session = await registerSession('cart-add')
    const product = await createProduct('Кружка валидации', '19.50', 10)

    const added = await addToCart(session, product.id, 1)
    expect(added.status).toBe(200)
    expect(added.body.data.cart.items).toHaveLength(1)
    expect(added.body.data.cart.items[0]).toMatchObject({
      productId: product.id,
      quantity: 1,
      price: '19.50',
    })

    const before = await readCart(session)
    const rowsBefore = await prisma.cartItem.count({ where: { userId: session.userId } })

    const invalidBodies: { label: string; body: Record<string, unknown> }[] = [
      { label: 'quantity 0', body: { productId: product.id, quantity: 0 } },
      { label: 'quantity 100', body: { productId: product.id, quantity: 100 } },
      { label: 'quantity -1', body: { productId: product.id, quantity: -1 } },
      { label: 'quantity 1.5', body: { productId: product.id, quantity: 1.5 } },
      { label: 'invalid productId', body: { productId: 'not-a-uuid', quantity: 1 } },
      { label: 'лишний userId', body: { productId: product.id, quantity: 1, userId: randomUUID() } },
      { label: 'лишний price', body: { productId: product.id, quantity: 1, price: '0.01' } },
    ]

    for (const invalid of invalidBodies) {
      const response = await session.agent
        .post('/api/v1/cart/items')
        .set('X-CSRF-Token', session.token)
        .send(invalid.body)

      expectValidationFailure(response, invalid.label)
    }

    expect(await readCart(session)).toEqual(before)
    expect(await prisma.cartItem.count({ where: { userId: session.userId } })).toBe(rowsBefore)
  })
})

describe('PATCH /api/v1/cart/items/:id', () => {
  it('обновляет количество и отклоняет невалидные значения', async () => {
    const session = await registerSession('cart-patch')
    const product = await createProduct('Плед валидации', '30.00', 10)

    const added = await addToCart(session, product.id, 1)
    expect(added.status).toBe(200)
    const itemId = added.body.data.cart.items[0].id as string

    const updated = await session.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', session.token)
      .send({ quantity: 2 })

    expect(updated.status).toBe(200)
    expect(updated.body.data.cart.items[0].quantity).toBe(2)

    const before = await readCart(session)

    const zero = await session.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', session.token)
      .send({ quantity: 0 })

    expectValidationFailure(zero, 'quantity 0')
    expect(await readCart(session)).toEqual(before)

    const invalidId = await session.agent
      .patch('/api/v1/cart/items/abc')
      .set('X-CSRF-Token', session.token)
      .send({ quantity: 2 })

    expectValidationFailure(invalidId, 'невалидный id')
  })

  it('возвращает 404 на чужую позицию', async () => {
    const owner = await registerSession('cart-owner')
    const intruder = await registerSession('cart-intruder')
    const product = await createProduct('Чужая позиция', '12.00', 10)

    const added = await addToCart(owner, product.id, 3)
    expect(added.status).toBe(200)
    const itemId = added.body.data.cart.items[0].id as string

    const before = await prisma.cartItem.findUniqueOrThrow({
      where: { id: itemId },
      select: { quantity: true, userId: true },
    })

    const response = await intruder.agent
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', intruder.token)
      .send({ quantity: 1 })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
    expect(await prisma.cartItem.findUniqueOrThrow({
      where: { id: itemId },
      select: { quantity: true, userId: true },
    })).toEqual(before)
    expect(intruder.userId).not.toBe(before.userId)
  })
})

describe('DELETE /api/v1/cart/items/:id', () => {
  it('удаляет позицию и отклоняет невалидный id', async () => {
    const session = await registerSession('cart-delete')
    const product = await createProduct('Удаляемый товар', '8.00', 5)

    const added = await addToCart(session, product.id, 1)
    expect(added.status).toBe(200)
    const itemId = added.body.data.cart.items[0].id as string

    const invalid = await session.agent
      .delete('/api/v1/cart/items/abc')
      .set('X-CSRF-Token', session.token)

    expectValidationFailure(invalid, 'невалидный id')

    const deleted = await session.agent
      .delete(`/api/v1/cart/items/${itemId}`)
      .set('X-CSRF-Token', session.token)

    expect(deleted.status).toBe(200)
    expect(deleted.body.data.cart.items).toHaveLength(0)
    expect(await prisma.cartItem.count({ where: { userId: session.userId } })).toBe(0)
  })
})

describe('DELETE /api/v1/cart', () => {
  it('очищает корзину', async () => {
    const session = await registerSession('cart-clear')
    const product = await createProduct('Очищаемый товар', '5.00', 5)

    expect((await addToCart(session, product.id, 2)).status).toBe(200)

    const response = await session.agent
      .delete('/api/v1/cart')
      .set('X-CSRF-Token', session.token)

    expect(response.status).toBe(200)
    expect(response.body.data.cart.items).toHaveLength(0)
    expect(await prisma.cartItem.count({ where: { userId: session.userId } })).toBe(0)
  })
})

describe('GET /api/v1/orders', () => {
  it('отдаёт список и отклоняет некорректные параметры', async () => {
    const session = await registerSession('orders-list')

    const list = await session.agent.get('/api/v1/orders?limit=100&offset=0')
    expect(list.status).toBe(200)
    expect(Array.isArray(list.body.data.items)).toBe(true)

    const queries = ['limit=101', 'offset=-1', 'status=BAD', `userId=${randomUUID()}`]

    for (const query of queries) {
      const response = await session.agent.get(`/api/v1/orders?${query}`)

      expectValidationFailure(response, query)
    }
  })
})

describe('POST /api/v1/orders', () => {
  it('требует корректный Idempotency-Key и пустое тело', async () => {
    const session = await registerSession('orders-validate')
    const product = await createProduct('Товар checkout', '10.00', 5)

    expect((await addToCart(session, product.id, 2)).status).toBe(200)

    const stockBefore = await readStock(product.id)
    const ordersBefore = await countOrders(session.userId)

    const missingKey = await session.agent
      .post('/api/v1/orders')
      .set('X-CSRF-Token', session.token)

    expectValidationFailure(missingKey, 'без Idempotency-Key')

    for (const key of ['short', 'bad key with spaces']) {
      const response = await checkout(session, key)

      expectValidationFailure(response, `ключ «${key}»`)
    }

    const withBody = await session.agent
      .post('/api/v1/orders')
      .set('X-CSRF-Token', session.token)
      .set('Idempotency-Key', `body-${runId}`)
      .send({
        userId: randomUUID(),
        totalAmount: '0.01',
        price: '0.01',
      })

    expectValidationFailure(withBody, 'служебные поля в теле')

    expect(await readStock(product.id)).toBe(stockBefore)
    expect(await countOrders(session.userId)).toBe(ordersBefore)
  })

  it('создаёт ровно один заказ и списывает остаток', async () => {
    const session = await registerSession('orders-create')
    const product = await createProduct('Лампа checkout', '25.00', 6)

    expect((await addToCart(session, product.id, 4)).status).toBe(200)

    const ordersBefore = await countOrders(session.userId)

    const response = await checkout(session, `create-${runId}`)

    expect(response.status).toBe(201)
    expect(response.body.data.order.totalAmount).toBe('100.00')
    expect(response.body.data.order.itemCount).toBe(1)

    expect(await countOrders(session.userId)).toBe(ordersBefore + 1)
    expect(await readStock(product.id)).toBe(2)
    expect(await prisma.cartItem.count({ where: { userId: session.userId } })).toBe(0)
  })
})

describe('GET /api/v1/orders/:id', () => {
  it('отдаёт свой заказ, скрывает чужой и отклоняет невалидный id', async () => {
    const owner = await registerSession('order-detail-owner')
    const stranger = await registerSession('order-detail-stranger')
    const product = await createProduct('Товар детали', '7.00', 5)

    expect((await addToCart(owner, product.id, 2)).status).toBe(200)

    const created = await checkout(owner, `detail-${runId}`)
    expect(created.status).toBe(201)
    const orderId = created.body.data.order.id as string

    const own = await owner.agent.get(`/api/v1/orders/${orderId}`)
    expect(own.status).toBe(200)
    expect(own.body.data.order.id).toBe(orderId)

    const foreign = await stranger.agent.get(`/api/v1/orders/${orderId}`)
    expect(foreign.status).toBe(404)
    expect(foreign.body.error.code).toBe('NOT_FOUND')

    const invalid = await owner.agent.get('/api/v1/orders/abc')
    expectValidationFailure(invalid, 'невалидный id')

    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PENDING')
  })
})

describe('POST /api/v1/orders/:id/cancel', () => {
  it('отменяет заказ, отклоняет тело и невалидный id', async () => {
    const session = await registerSession('order-cancel')
    const product = await createProduct('Товар отмены', '11.00', 4)

    expect((await addToCart(session, product.id, 2)).status).toBe(200)

    const created = await checkout(session, `cancel-${runId}`)
    expect(created.status).toBe(201)
    const orderId = created.body.data.order.id as string
    expect(await readStock(product.id)).toBe(2)

    const withBody = await session.agent
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('X-CSRF-Token', session.token)
      .send({ reason: 'передумал' })

    expectValidationFailure(withBody, 'тело отмены')
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PENDING')
    expect(await readStock(product.id)).toBe(2)

    const invalid = await session.agent
      .post('/api/v1/orders/abc/cancel')
      .set('X-CSRF-Token', session.token)

    expectValidationFailure(invalid, 'невалидный id')

    const cancelled = await session.agent
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('X-CSRF-Token', session.token)

    expect(cancelled.status).toBe(200)
    expect(cancelled.body.data.order.status).toBe('CANCELLED')
    expect(await readStock(product.id)).toBe(4)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'CANCELLED',
    )
  })
})

describe('Служебные endpoint', () => {
  it('GET /api/v1/health отвечает 200', async () => {
    const response = await request(app).get('/api/v1/health')

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)
  })

  it('GET /api/v1/auth/csrf выдаёт токен и cookie csrf_token', async () => {
    const response = await request(app).get('/api/v1/auth/csrf')

    expect(response.status).toBe(200)
    expect(response.body.success).toBe(true)

    const token = response.body.data.csrfToken as string
    expect(typeof token).toBe('string')
    expect(token.length).toBeGreaterThan(0)

    const rawCookies = response.headers['set-cookie']
    const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : []
    const csrfCookie = cookies.find((value) => value.startsWith('csrf_token='))

    expect(csrfCookie).toBeDefined()
    expect(csrfCookie).toContain(token)
  })
})
