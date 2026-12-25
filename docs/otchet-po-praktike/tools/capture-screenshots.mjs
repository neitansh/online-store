import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import path from 'node:path'

const BASE = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:5173'
const OUT = path.resolve('docs/otchet-po-praktike/screenshots')
const BUYER_EMAIL = `report-buyer-${Date.now()}@example.test`
const BUYER_PASSWORD = 'ReportBuyer-2026!'
const ADMIN_EMAIL = 'report-admin@example.test'
const ADMIN_PASSWORD = 'ReportAdminPass-2026!'

await fs.mkdir(OUT, { recursive: true })

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: 'ru-RU',
  reducedMotion: 'reduce',
})
context.setDefaultTimeout(20_000)
const page = await context.newPage()

async function settle(ms = 500) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.evaluate(() => document.fonts?.ready).catch(() => {})
  await page.waitForTimeout(ms)
}
async function shot(name) {
  await settle(450)
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false })
  console.log('shot', name)
}

try {
  await page.goto(BASE + '/')
  await settle(900)
  await shot('01-home')

  await page.goto(BASE + '/products')
  await page.locator('article').first().waitFor()
  await settle(700)
  await shot('02-catalog')

  const firstCard = page.locator('article').first()
  const productName = (await firstCard.getByRole('heading').innerText()).trim()
  console.log('product:', productName)
  await firstCard.getByRole('link').first().click()
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/)
  await page.getByRole('heading', { level: 1 }).waitFor()
  await settle(700)
  await shot('03-product')

  const productUrl = page.url()

  await page.goto(BASE + '/auth/register')
  await settle(600)
  await shot('04-register')

  await page.goto(BASE + '/auth/login')
  await settle(600)
  await shot('05-login')

  await page.goto(BASE + '/auth/register')
  await page.getByLabel('Email').fill(BUYER_EMAIL)
  await page.getByLabel(/^Пароль/).fill(BUYER_PASSWORD)
  await page.getByLabel('Повторите пароль').fill(BUYER_PASSWORD)
  await page.getByRole('button', { name: /Создать аккаунт|Зарегистрироваться/ }).click()
  await page.waitForURL(BASE + '/')
  await settle(600)

  await page.goto(productUrl)
  await page.getByRole('button', { name: 'В корзину' }).first().click()
  await page.getByRole('status').waitFor().catch(() => {})
  await settle(400)
  await page.goto(BASE + '/cart')
  await page.getByRole('heading', { name: 'Корзина' }).waitFor()
  await settle(500)
  await shot('06-cart')

  await page.goto(BASE + '/checkout')
  await settle(600)
  await shot('07-checkout')

  await page.getByRole('button', { name: /Подтвердить заказ/ }).click()
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/)
  await page.getByRole('heading', { name: /^Заказ/ }).waitFor()
  await settle(600)
  await shot('08-order-detail')
  const orderId = new URL(page.url()).pathname.split('/').pop()
  console.log('order:', orderId)

  await page.goto(BASE + '/orders')
  await page.getByRole('heading', { name: 'Мои заказы' }).waitFor()
  await settle(500)
  await shot('09-orders')

  await page.goto(BASE + '/admin')
  await page.waitForURL(/\/403$/)
  await settle(500)
  await shot('10-forbidden')

  await page.goto(BASE + '/account')
  await page.getByRole('button', { name: 'Выйти из аккаунта' }).click()
  await page.getByRole('link', { name: 'Войти' }).waitFor()
  await settle(300)

  await page.goto(BASE + '/auth/login')
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel(/^Пароль/).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(BASE + '/')
  await settle(500)

  await page.goto(BASE + '/admin')
  await page.getByRole('heading', { name: 'Админ-панель' }).waitFor()
  await settle(600)
  await shot('11-admin-dashboard')

  await page.goto(BASE + '/admin/products')
  await page.getByRole('heading').first().waitFor()
  await settle(600)
  await shot('12-admin-products')

  await page.goto(BASE + '/admin/products/create')
  await page.getByRole('heading').first().waitFor()
  await settle(500)
  await shot('13-admin-product-create')

  await page.goto(BASE + '/admin/users')
  await page.getByRole('heading').first().waitFor()
  await settle(600)
  await shot('14-admin-users')

  await page.goto(BASE + '/admin/orders')
  await page.getByRole('heading').first().waitFor()
  await settle(600)
  await shot('15-admin-orders')

  console.log(JSON.stringify({ ok: true, productName, orderId, buyerEmail: BUYER_EMAIL }))
} finally {
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
}
