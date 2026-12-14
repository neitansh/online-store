import { randomUUID } from 'node:crypto'

import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env['SESSION_SECRET'] ??= 'test-session-secret-value-32-chars-min'
process.env['NODE_ENV'] ??= 'test'
process.env['COOKIE_SECURE'] ??= 'false'
process.env['RATE_LIMIT_ENABLED'] ??= 'false'

const { createApp } = await import('#/app')
const { prisma } = await import('#/database/prisma')
const { changeUserRole } = await import('#/services/admin.service')

const app = await createApp()

const runId = randomUUID().replace(/-/g, '').slice(0, 12)
const userIds: string[] = []
const productIds: string[] = []

const PASSWORD = 'TestPassword-2026!'
const INVALID_CREDENTIALS = 'Неверный email или пароль'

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
  const email = `admin-security-${runId}-${label}@example.test`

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

async function readUser(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true, isBlocked: true },
  })
}

async function readProduct(productId: string) {
  return prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { name: true, price: true, stock: true, isActive: true },
  })
}

async function loginAttempt(email: string, password: string): Promise<request.Response> {
  const agent = request.agent(app)
  const csrf = await agent.get('/api/v1/auth/csrf')
  const token = csrf.body.data.csrfToken as string

  return agent.post('/api/v1/auth/login').set('X-CSRF-Token', token).send({ email, password })
}

let user: TestSession
let admin: TestSession
let target: TestSession
let blocked: TestSession

beforeAll(async () => {
  user = await registerUser('user')
  admin = await registerUser('admin')
  target = await registerUser('target')
  blocked = await registerUser('blocked')

  await setRole(admin.userId, 'ADMIN')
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

describe('Доступ к административному API', () => {
  it('без авторизации административные маршруты отдают 401', async () => {
    const responses = await Promise.all([
      request(app).get('/api/v1/admin/stats'),
      request(app).get('/api/v1/admin/users'),
      request(app).get('/api/v1/admin/orders'),
    ])

    for (const response of responses) {
      expect(response.status).toBe(401)
      expect(response.body.error.code).toBe('UNAUTHENTICATED')
    }
  })

  it('обычный USER получает 403 на всех административных маршрутах', async () => {
    const checks = [
      await user.agent.get('/api/v1/admin/stats'),
      await user.agent.get('/api/v1/admin/users'),
      await user.agent.get('/api/v1/admin/orders'),
      await user.agent.get('/api/v1/admin/products'),
      await user.agent.get(`/api/v1/admin/products/${target.userId}`),
      await user.agent
        .post('/api/v1/admin/products')
        .set('X-CSRF-Token', user.token)
        .send({ name: `USER ${runId}`, price: '10.00', stock: 1 }),
      await user.agent
        .patch(`/api/v1/admin/users/${target.userId}/role`)
        .set('X-CSRF-Token', user.token)
        .send({ role: 'ADMIN' }),
    ]

    for (const response of checks) {
      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('FORBIDDEN')
    }

    // Ни одна попытка не изменила данные.
    expect((await readUser(target.userId)).role).toBe('USER')
    expect(await prisma.product.count({ where: { name: `USER ${runId}` } })).toBe(0)
  })

  it('ADMIN получает 200 на stats, users, orders и 201 на создание товара', async () => {
    const stats = await admin.agent.get('/api/v1/admin/stats')
    expect(stats.status).toBe(200)

    const users = await admin.agent.get('/api/v1/admin/users?limit=5&offset=0')
    expect(users.status).toBe(200)
    expect(Array.isArray(users.body.data.items)).toBe(true)
    expect(typeof users.body.data.total).toBe('number')
    expect(users.body.meta.pagination.page).toBe(1)

    const orders = await admin.agent.get('/api/v1/admin/orders?limit=5&offset=0')
    expect(orders.status).toBe(200)
    expect(Array.isArray(orders.body.data.items)).toBe(true)

    const created = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name: `ADMIN ${runId}`, price: '11.00', stock: 2 })

    expect(created.status).toBe(201)
    productIds.push(created.body.data.product.id as string)
    expect(created.body.data.product.isActive).toBe(true)
  })

  it('контракт статистики: счётчики, строка revenue и ordersByStatus', async () => {
    const response = await admin.agent.get('/api/v1/admin/stats')
    expect(response.status).toBe(200)

    const stats = response.body.data.stats as {
      usersCount: number
      productsCount: number
      ordersCount: number
      revenue: string
      ordersByStatus: Record<string, number>
    }

    expect(Object.keys(stats).sort()).toEqual([
      'ordersByStatus',
      'ordersCount',
      'productsCount',
      'revenue',
      'usersCount',
    ])

    expect(Number.isInteger(stats.usersCount)).toBe(true)
    expect(Number.isInteger(stats.productsCount)).toBe(true)
    expect(Number.isInteger(stats.ordersCount)).toBe(true)
    expect(stats.usersCount).toBeGreaterThanOrEqual(userIds.length)
    expect(stats.productsCount).toBeGreaterThanOrEqual(1)

    expect(typeof stats.revenue).toBe('string')
    expect(stats.revenue).toMatch(/^\d+\.\d{2}$/)
    expect(Number(stats.revenue)).toBeGreaterThanOrEqual(0)

    expect(Object.keys(stats.ordersByStatus).sort()).toEqual([
      'CANCELLED',
      'DELIVERED',
      'PAID',
      'PENDING',
      'SHIPPED',
    ])

    const sum = Object.values(stats.ordersByStatus).reduce((total, value) => total + value, 0)
    expect(sum).toBe(stats.ordersCount)
  })
})

describe('Администрирование товаров', () => {
  it('создаёт, редактирует и мягко удаляет товар', async () => {
    const name = `Товар ${runId}`

    const created = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name, description: 'Описание', price: '123.45', stock: 7 })

    expect(created.status).toBe(201)

    const productId = created.body.data.product.id as string
    productIds.push(productId)

    expect(created.body.data.product).toMatchObject({
      name,
      price: '123.45',
      stock: 7,
      isActive: true,
    })

    const stored = await readProduct(productId)
    expect(stored).toMatchObject({ name, stock: 7, isActive: true })
    expect(stored.price.toFixed(2)).toBe('123.45')

    // Товар виден в публичном каталоге до мягкого удаления.
    const search = await request(app).get(`/api/v1/products?q=${encodeURIComponent(name)}`)
    expect(search.status).toBe(200)
    expect(search.body.data.items.map((item: { id: string }) => item.id)).toContain(productId)

    const publicDetail = await request(app).get(`/api/v1/products/${productId}`)
    expect(publicDetail.status).toBe(200)
    expect(publicDetail.body.data.product.id).toBe(productId)

    const updatedName = `Товар ${runId} обновлён`
    const updated = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ name: updatedName, price: '99.90', stock: 3 })

    expect(updated.status).toBe(200)
    expect(updated.body.data.product).toMatchObject({ name: updatedName, price: '99.90', stock: 3 })

    const afterUpdate = await readProduct(productId)
    expect(afterUpdate.stock).toBe(3)
    expect(afterUpdate.price.toFixed(2)).toBe('99.90')

    const deleted = await admin.agent
      .delete(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)

    expect(deleted.status).toBe(200)
    expect(deleted.body.data.product.isActive).toBe(false)

    // Мягкое удаление: строка остаётся, но скрыта из витрины.
    const afterDelete = await readProduct(productId)
    expect(afterDelete.isActive).toBe(false)
    expect(afterDelete.name).toBe(updatedName)

    const hiddenDetail = await request(app).get(`/api/v1/products/${productId}`)
    expect(hiddenDetail.status).toBe(404)
    expect(hiddenDetail.body.error.code).toBe('NOT_FOUND')

    const hiddenSearch = await request(app).get(
      `/api/v1/products?q=${encodeURIComponent(updatedName)}`,
    )
    expect(hiddenSearch.status).toBe(200)
    expect(hiddenSearch.body.data.total).toBe(0)

    // Админский API видит скрытые товары, позволяет их редактировать и восстановить.
    const adminAll = await admin.agent.get(
      `/api/v1/admin/products?status=all&q=${encodeURIComponent(updatedName)}`,
    )
    expect(adminAll.status).toBe(200)
    expect(adminAll.body.data.items.map((item: { id: string }) => item.id)).toContain(productId)

    const adminInactive = await admin.agent.get(
      `/api/v1/admin/products?status=inactive&q=${encodeURIComponent(updatedName)}`,
    )
    expect(adminInactive.status).toBe(200)
    expect(adminInactive.body.data.items.map((item: { id: string }) => item.id)).toContain(productId)

    const adminActive = await admin.agent.get(
      `/api/v1/admin/products?status=active&q=${encodeURIComponent(updatedName)}`,
    )
    expect(adminActive.status).toBe(200)
    expect(adminActive.body.data.items.map((item: { id: string }) => item.id)).not.toContain(
      productId,
    )

    const adminHiddenDetail = await admin.agent.get(`/api/v1/admin/products/${productId}`)
    expect(adminHiddenDetail.status).toBe(200)
    expect(adminHiddenDetail.body.data.product).toMatchObject({ id: productId, isActive: false })

    const editHidden = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ stock: 9 })

    expect(editHidden.status).toBe(200)
    expect(editHidden.body.data.product).toMatchObject({ stock: 9, isActive: false })
    expect((await readProduct(productId)).isActive).toBe(false)

    const restored = await admin.agent
      .patch(`/api/v1/admin/products/${productId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ isActive: true })

    expect(restored.status).toBe(200)
    expect(restored.body.data.product.isActive).toBe(true)
    expect((await readProduct(productId)).isActive).toBe(true)

    const publicAgain = await request(app).get(`/api/v1/products/${productId}`)
    expect(publicAgain.status).toBe(200)
    expect(publicAgain.body.data.product.isActive).toBe(true)
  })

  it('отдаёт 404 на несуществующий товар и 422 на невалидные поля', async () => {
    const missingId = randomUUID()

    const patchMissing = await admin.agent
      .patch(`/api/v1/admin/products/${missingId}`)
      .set('X-CSRF-Token', admin.token)
      .send({ stock: 1 })

    expect(patchMissing.status).toBe(404)
    expect(patchMissing.body.error.code).toBe('NOT_FOUND')

    const deleteMissing = await admin.agent
      .delete(`/api/v1/admin/products/${missingId}`)
      .set('X-CSRF-Token', admin.token)

    expect(deleteMissing.status).toBe(404)

    const invalidPrice = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name: `Плохой ${runId}`, price: '-1.00', stock: 1 })

    expect(invalidPrice.status).toBe(422)
    expect(invalidPrice.body.error.code).toBe('VALIDATION_ERROR')

    const negativeStock = await admin.agent
      .post('/api/v1/admin/products')
      .set('X-CSRF-Token', admin.token)
      .send({ name: `Плохой ${runId}`, price: '1.00', stock: -5 })

    expect(negativeStock.status).toBe(422)
    expect(await prisma.product.count({ where: { name: `Плохой ${runId}` } })).toBe(0)
  })
})

describe('Смена статуса заказа администратором', () => {
  it('PENDING→PAID разрешён, PENDING→SHIPPED запрещён, отмена возвращает остаток один раз', async () => {
    const product = await prisma.product.create({
      data: { name: `Заказной ${runId}`, price: '50.00', stock: 5 },
      select: { id: true },
    })
    productIds.push(product.id)

    const added = await user.agent
      .post('/api/v1/cart/items')
      .set('X-CSRF-Token', user.token)
      .send({ productId: product.id, quantity: 2 })
    expect(added.status).toBe(200)

    const checkout = await user.agent
      .post('/api/v1/orders')
      .set('X-CSRF-Token', user.token)
      .set('Idempotency-Key', `admin-status-${runId}`)

    expect(checkout.status).toBe(201)

    const orderId = checkout.body.data.order.id as string
    expect(checkout.body.data.order.status).toBe('PENDING')
    expect((await readProduct(product.id)).stock).toBe(3)

    const forbiddenTransition = await admin.agent
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'SHIPPED' })

    expect(forbiddenTransition.status).toBe(409)
    expect(forbiddenTransition.body.error.code).toBe('INVALID_ORDER_STATUS')

    const storedPending = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true },
    })
    expect(storedPending.status).toBe('PENDING')
    expect((await readProduct(product.id)).stock).toBe(3)

    const paid = await admin.agent
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID' })

    expect(paid.status).toBe(200)
    expect(paid.body.data.order.status).toBe('PAID')
    expect(paid.body.data.order.totalAmount).toBe('100.00')
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } }))
      .toMatchObject({ status: 'PAID' })

    const cancelled = await admin.agent
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'CANCELLED' })

    expect(cancelled.status).toBe(200)
    expect(cancelled.body.data.order.status).toBe('CANCELLED')
    expect((await readProduct(product.id)).stock).toBe(5)

    const repeated = await admin.agent
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'CANCELLED' })

    expect(repeated.status).toBe(200)
    expect(repeated.body.data.order.status).toBe('CANCELLED')
    expect((await readProduct(product.id)).stock).toBe(5)

    const auditCount = await prisma.auditLog.count({
      where: { action: 'order.status_changed', entityId: orderId },
    })
    expect(auditCount).toBe(2)

    // CANCELLED — финальный статус: дальше менять нельзя.
    const afterCancel = await admin.agent
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PENDING' })

    expect(afterCancel.status).toBe(409)
    expect(afterCancel.body.error.code).toBe('INVALID_ORDER_STATUS')
  })

  it('показывает заказ в админском списке, детали и отклоняет неизвестный статус', async () => {
    const product = await prisma.product.create({
      data: { name: `Список ${runId}`, price: '5.00', stock: 3 },
      select: { id: true },
    })
    productIds.push(product.id)

    await user.agent
      .post('/api/v1/cart/items')
      .set('X-CSRF-Token', user.token)
      .send({ productId: product.id, quantity: 1 })

    const checkout = await user.agent
      .post('/api/v1/orders')
      .set('X-CSRF-Token', user.token)
      .set('Idempotency-Key', `admin-list-${runId}`)

    expect(checkout.status).toBe(201)
    const orderId = checkout.body.data.order.id as string

    const list = await admin.agent.get('/api/v1/admin/orders?limit=100&offset=0&status=PENDING')
    expect(list.status).toBe(200)

    const listed = list.body.data.items.find((item: { id: string }) => item.id === orderId)
    expect(listed).toMatchObject({ id: orderId, status: 'PENDING', totalAmount: '5.00', itemCount: 1 })
    expect(listed.userEmail).toBe(user.email)

    const detail = await admin.agent.get(`/api/v1/admin/orders/${orderId}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.order.items).toHaveLength(1)
    expect(detail.body.data.order.items[0]).toMatchObject({
      productId: product.id,
      quantity: 1,
      price: '5.00',
      lineTotal: '5.00',
    })

    const unknownStatus = await admin.agent
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'REFUNDED' })

    expect(unknownStatus.status).toBe(422)
    expect(unknownStatus.body.error.code).toBe('VALIDATION_ERROR')

    const missing = await admin.agent
      .patch(`/api/v1/admin/orders/${randomUUID()}/status`)
      .set('X-CSRF-Token', admin.token)
      .send({ status: 'PAID' })

    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')
  })
})

describe('Управление ролями пользователей', () => {
  it('повышает USER до ADMIN, фиксирует аудит и сразу даёт доступ к админке', async () => {
    const promoted = await admin.agent
      .patch(`/api/v1/admin/users/${target.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'ADMIN' })

    expect(promoted.status).toBe(200)
    expect(promoted.body.data.user).toMatchObject({ id: target.userId, role: 'ADMIN' })
    expect((await readUser(target.userId)).role).toBe('ADMIN')

    const audit = await prisma.auditLog.count({
      where: { action: 'user.role_changed', entityId: target.userId },
    })
    expect(audit).toBe(1)

    // Смена роли отзывает все сессии цели: старая сессия больше не действует.
    const revoked = await target.agent.get('/api/v1/admin/stats')
    expect(revoked.status).toBe(401)

    // После повторного входа роль читается из БД, и доступ появляется.
    const reloginCsrf = await target.agent.get('/api/v1/auth/csrf')
    target.token = reloginCsrf.body.data.csrfToken as string
    const relogin = await target.agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', target.token)
      .send({ email: target.email, password: PASSWORD })
    expect(relogin.status).toBe(200)

    const stats = await target.agent.get('/api/v1/admin/stats')
    expect(stats.status).toBe(200)
  })

  it('запрещает изменять собственную роль', async () => {
    const selfChangeAdmin = await admin.agent
      .patch(`/api/v1/admin/users/${admin.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'USER' })

    expect(selfChangeAdmin.status).toBe(409)
    expect(selfChangeAdmin.body.error.code).toBe('CONFLICT')
    expect((await readUser(admin.userId)).role).toBe('ADMIN')

    const selfChangeTarget = await target.agent
      .patch(`/api/v1/admin/users/${target.userId}/role`)
      .set('X-CSRF-Token', target.token)
      .send({ role: 'USER' })

    expect(selfChangeTarget.status).toBe(409)
    expect((await readUser(target.userId)).role).toBe('ADMIN')
  })

  it('отклоняет невалидную роль и несуществующего пользователя', async () => {
    const invalid = await admin.agent
      .patch(`/api/v1/admin/users/${target.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'SUPERUSER' })

    expect(invalid.status).toBe(422)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
    expect((await readUser(target.userId)).role).toBe('ADMIN')

    const missing = await admin.agent
      .patch(`/api/v1/admin/users/${randomUUID()}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'USER' })

    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')
  })

  it('запрещает снять роль с последнего администратора', async () => {
    // В dev-БД могут быть другие администраторы; временно убираем их из
    // уравнения, чтобы проверить именно инвариант сервиса, и восстанавливаем.
    const otherAdmins = await prisma.user.findMany({
      where: { role: 'ADMIN', id: { not: admin.userId } },
      select: { id: true },
    })
    const otherAdminIds = otherAdmins.map((item) => item.id)
    if (otherAdminIds.length > 0) {
      await prisma.user.updateMany({ where: { id: { in: otherAdminIds } }, data: { role: 'USER' } })
    }

    try {
      await setRole(target.userId, 'USER')
      expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1)

    const httpSelf = await admin.agent
      .patch(`/api/v1/admin/users/${admin.userId}/role`)
      .set('X-CSRF-Token', admin.token)
      .send({ role: 'USER' })

    expect(httpSelf.status).toBe(409)
    expect(httpSelf.body.error.code).toBe('CONFLICT')
    expect((await readUser(admin.userId)).role).toBe('ADMIN')

    // Через HTTP защита «последнего администратора» недостижима: актор обязан
    // сам быть ADMIN, а если он единственный — срабатывает запрет на смену
    // собственной роли. Инвариант проверяется на уровне сервиса.
    await expect(changeUserRole(user.userId, admin.userId, 'USER')).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'Нельзя лишить систему последнего администратора',
    })

      expect((await readUser(admin.userId)).role).toBe('ADMIN')
      expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1)
    } finally {
      if (otherAdminIds.length > 0) {
        await prisma.user.updateMany({ where: { id: { in: otherAdminIds } }, data: { role: 'ADMIN' } })
      }
    }
  })
})

describe('Блокировка пользователя', () => {
  it('заблокированный пользователь не может войти и получает тот же ответ, что при неверном пароле', async () => {
    const wrongPassword = await loginAttempt(target.email, 'wrong-password-123')
    expect(wrongPassword.status).toBe(401)
    expect(wrongPassword.body.error.code).toBe('UNAUTHENTICATED')
    expect(wrongPassword.body.error.message).toBe(INVALID_CREDENTIALS)

    await prisma.user.update({ where: { id: blocked.userId }, data: { isBlocked: true } })
    expect((await readUser(blocked.userId)).isBlocked).toBe(true)

    const blockedLogin = await loginAttempt(blocked.email, PASSWORD)
    expect(blockedLogin.status).toBe(401)
    expect(blockedLogin.body.error.code).toBe(wrongPassword.body.error.code)
    expect(blockedLogin.body.error.message).toBe(INVALID_CREDENTIALS)
    expect(blockedLogin.body.data).toBeNull()
    expect(blockedLogin.headers['set-cookie']).toBeUndefined()

    // Уже выданная сессия заблокированного пользователя тоже не работает.
    const me = await blocked.agent.get('/api/v1/auth/me')
    expect(me.status).toBe(401)
    expect(me.body.error.code).toBe('UNAUTHENTICATED')

    // Разблокировка возвращает доступ с тем же паролем.
    await prisma.user.update({ where: { id: blocked.userId }, data: { isBlocked: false } })
    const restored = await loginAttempt(blocked.email, PASSWORD)
    expect(restored.status).toBe(200)
    expect(restored.body.data.user.id).toBe(blocked.userId)
  })
})
