import { expect, test } from '@playwright/test'

import { uniqueEmail } from './env'
import {
  addToCartApi,
  adminApiSession,
  checkoutApi,
  getFirstInStockProduct,
  registerApiSession,
} from './helpers'

test('сценарий 3: чужой заказ нельзя прочитать, отменить или изменить', async () => {
  const owner = await registerApiSession(uniqueEmail('e2e-owner'))
  const stranger = await registerApiSession(uniqueEmail('e2e-stranger'))
  const product = await getFirstInStockProduct(owner.context, 2)
  await addToCartApi(owner, product.id, 2)
  const order = await checkoutApi(owner, `e2e-owner-${Date.now()}`)

  const before = await owner.context.get(`/api/v1/products/${product.id}`)
  expect(before.status()).toBe(200)
  const stockBefore = (await before.json()).data.product.stock as number
  expect(stockBefore).toBe(product.stock - 2)

  const foreignRead = await stranger.context.get(`/api/v1/orders/${order.id}`)
  expect(foreignRead.status()).toBe(404)

  const foreignCancel = await stranger.context.post(`/api/v1/orders/${order.id}/cancel`, {
    headers: { 'X-CSRF-Token': stranger.csrf },
  })
  expect(foreignCancel.status()).toBe(404)

  const foreignAdminChange = await stranger.context.patch(
    `/api/v1/admin/orders/${order.id}/status`,
    {
      headers: { 'X-CSRF-Token': stranger.csrf },
      data: { status: 'CANCELLED' },
    },
  )
  expect(foreignAdminChange.status()).toBe(403)

  const after = await owner.context.get(`/api/v1/products/${product.id}`)
  expect((await after.json()).data.product.stock).toBe(stockBefore)

  const ownerOrder = await owner.context.get(`/api/v1/orders/${order.id}`)
  expect(ownerOrder.status()).toBe(200)
  expect((await ownerOrder.json()).data.order.status).toBe('PENDING')

  await owner.context.dispose()
  await stranger.context.dispose()
})

test('сценарий 4: конкурентное оформление не продаёт больше остатка', async () => {
  const admin = await adminApiSession()
  const productName = `E2E race ${Date.now()}`
  const created = await admin.context.post('/api/v1/admin/products', {
    headers: { 'X-CSRF-Token': admin.csrf },
    data: {
      name: productName,
      description: 'Остаток 1 для конкурентного теста',
      price: '100.00',
      stock: 1,
      isActive: true,
    },
  })
  expect(created.status()).toBe(201)
  const productId = (await created.json()).data.product.id as string

  const first = await registerApiSession(uniqueEmail('e2e-race-first'))
  const second = await registerApiSession(uniqueEmail('e2e-race-second'))
  await addToCartApi(first, productId, 1)
  await addToCartApi(second, productId, 1)

  const [left, right] = await Promise.all([
    first.context.post('/api/v1/orders', {
      headers: { 'X-CSRF-Token': first.csrf, 'Idempotency-Key': `race-a-${Date.now()}` },
    }),
    second.context.post('/api/v1/orders', {
      headers: { 'X-CSRF-Token': second.csrf, 'Idempotency-Key': `race-b-${Date.now()}` },
    }),
  ])

  expect([left.status(), right.status()].sort()).toEqual([201, 409])
  const failed = left.status() === 409 ? first : second
  const succeeded = left.status() === 201 ? first : second

  const publicProduct = await admin.context.get(`/api/v1/products/${productId}`)
  expect((await publicProduct.json()).data.product.stock).toBe(0)

  const failedOrders = await failed.context.get('/api/v1/orders')
  expect((await failedOrders.json()).data.total).toBe(0)
  const failedCart = await failed.context.get('/api/v1/cart')
  expect((await failedCart.json()).data.cart.items).toHaveLength(1)

  const successOrders = await succeeded.context.get('/api/v1/orders')
  expect((await successOrders.json()).data.total).toBe(1)
  const successCart = await succeeded.context.get('/api/v1/cart')
  expect((await successCart.json()).data.cart.items).toHaveLength(0)

  await first.context.dispose()
  await second.context.dispose()
  await admin.context.dispose()
})
