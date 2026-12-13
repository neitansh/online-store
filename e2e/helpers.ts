import { expect, request, type APIRequestContext, type Page } from '@playwright/test'

import { E2E_BASE_URL, E2E_USER_PASSWORD } from './env'

export interface ApiSession {
  context: APIRequestContext
  csrf: string
}

export async function createApiSession(
  email: string,
  password: string,
): Promise<ApiSession> {
  const context = await request.newContext({ baseURL: E2E_BASE_URL })
  const csrfResponse = await context.get('/api/v1/auth/csrf')
  expect(csrfResponse.ok()).toBeTruthy()
  const csrf = (await csrfResponse.json()).data.csrfToken as string

  const login = await context.post('/api/v1/auth/login', {
    headers: { 'X-CSRF-Token': csrf },
    data: { email, password },
  })
  expect(login.status()).toBe(200)

  return { context, csrf }
}

export async function registerApiSession(email: string): Promise<ApiSession> {
  const context = await request.newContext({ baseURL: E2E_BASE_URL })
  const csrfResponse = await context.get('/api/v1/auth/csrf')
  expect(csrfResponse.ok()).toBeTruthy()
  const csrf = (await csrfResponse.json()).data.csrfToken as string

  const register = await context.post('/api/v1/auth/register', {
    headers: { 'X-CSRF-Token': csrf },
    data: { email, password: E2E_USER_PASSWORD },
  })
  expect(register.status()).toBe(201)

  return { context, csrf }
}

export async function adminApiSession(): Promise<ApiSession> {
  const { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } = await import('./env')
  return createApiSession(E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD)
}

export async function getFirstInStockProduct(
  context: APIRequestContext,
  minStock = 1,
): Promise<{ id: string; name: string; price: string; stock: number }> {
  const response = await context.get('/api/v1/products?limit=20&offset=0')
  expect(response.ok()).toBeTruthy()
  const products = (await response.json()).data.items as Array<{
    id: string
    name: string
    price: string
    stock: number
  }>
  const product = products.find((item) => item.stock >= minStock)
  expect(product).toBeTruthy()
  return product!
}

export async function addToCartApi(
  session: ApiSession,
  productId: string,
  quantity: number,
): Promise<void> {
  const response = await session.context.post('/api/v1/cart/items', {
    headers: { 'X-CSRF-Token': session.csrf },
    data: { productId, quantity },
  })
  expect(response.status()).toBe(200)
}

export async function checkoutApi(
  session: ApiSession,
  key: string,
): Promise<{ id: string; status: string; totalAmount: string }> {
  const response = await session.context.post('/api/v1/orders', {
    headers: {
      'X-CSRF-Token': session.csrf,
      'Idempotency-Key': key,
    },
  })
  expect(response.status()).toBe(201)
  return (await response.json()).data.order
}

export async function registerViaUi(page: Page, email: string): Promise<void> {
  await page.goto('/auth/register')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel(/^Пароль/).fill(E2E_USER_PASSWORD)
  await page.getByLabel(/^Повторите пароль/).fill(E2E_USER_PASSWORD)
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByText(email)).toBeVisible()
}

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel(/^Пароль/).fill(password)
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByText(email)).toBeVisible()
}
