import { expect, test } from '@playwright/test'

import { E2E_USER_PASSWORD, uniqueEmail } from './env'
import { loginViaUi } from './helpers'

test('сценарий 1: регистрация, корзина, заказ, история и сохранение сессии', async ({ page }) => {
  const email = uniqueEmail('e2e-buyer')

  await test.step('открывает магазин и регистрируется', async () => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.goto('/auth/register')

    await page.getByLabel('Email').fill(email)
    await page.getByLabel(/^Пароль/).fill(E2E_USER_PASSWORD)
    await page.getByLabel('Повторите пароль').fill(E2E_USER_PASSWORD)
    await page.getByRole('button', { name: /Создать аккаунт/ }).click()

    await expect(page).toHaveURL('/')
    await expect(page.getByText(email, { exact: true })).toBeVisible()
  })

  await test.step('открывает каталог и товар', async () => {
    await page.goto(`/products?q=${encodeURIComponent('VECTOR 1')}`)
    const firstCard = page.locator('article').first()
    await expect(firstCard).toBeVisible()
    await expect(firstCard.getByText(/в наличии [2-9]/)).toBeVisible()
    const productName = (await firstCard.getByRole('heading').innerText()).trim()

    await firstCard.getByRole('link').first().click()
    await expect(page.getByRole('heading', { level: 1, name: productName })).toBeVisible()
  })

  const productName = await page.getByRole('heading', { level: 1 }).innerText()

  await test.step('добавляет товар и меняет количество', async () => {
    await page.getByRole('button', { name: 'В корзину' }).first().click()
    await expect(page.getByRole('status')).toContainText('Товар добавлен')
    await page.getByRole('link', { name: /Открыть корзину/ }).click()

    await expect(page.getByRole('heading', { name: 'Корзина' })).toBeVisible()
    await expect(page.getByText(productName).first()).toBeVisible()
    await page.getByRole('button', { name: 'Увеличить количество' }).click()
    await expect(page.getByRole('link', { name: 'Корзина, товаров: 2' })).toBeVisible()
  })

  let orderId = ''

  await test.step('оформляет заказ и видит подтверждение', async () => {
    await page.getByRole('link', { name: /Оформить заказ/ }).click()
    await expect(page).toHaveURL('/checkout')
    await page.getByRole('button', { name: /Подтвердить заказ/ }).click()
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/)
    orderId = new URL(page.url()).pathname.split('/').pop() ?? ''

    await expect(page.getByRole('heading', { name: /^Заказ/ })).toBeVisible()
    await expect(page.getByText('Ожидает оплаты').first()).toBeVisible()
    await expect(page.getByText(new RegExp(orderId))).toBeVisible()
  })

  await test.step('открывает историю и детали заказа', async () => {
    await page.getByRole('link', { name: /Все заказы/ }).click()
    await expect(page.getByRole('heading', { name: 'Мои заказы' })).toBeVisible()
    await expect(page.getByRole('link', { name: new RegExp(orderId) })).toBeVisible()

    await page.getByRole('link', { name: /Открыть/ }).first().click()
    await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`))
    await expect(page.getByRole('heading', { name: /^Заказ/ })).toBeVisible()
    await expect(page.getByText(productName).first()).toBeVisible()
  })

  await test.step('корзина сохраняется после выхода и повторного входа', async () => {
    await page.goto(`/products?q=${encodeURIComponent('VECTOR 1')}`)
    await page.locator('article').first().getByRole('link').first().click()
    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.getByRole('button', { name: 'В корзину' }).first().click()
    await expect(page.getByRole('link', { name: /Корзина, товаров: 1/ })).toBeVisible()

    await page.goto('/account')
    await page.getByRole('button', { name: 'Выйти из аккаунта' }).click()
    await expect(page.getByRole('link', { name: 'Войти' })).toBeVisible()

    await page.context().clearCookies()

    await loginViaUi(page, email, E2E_USER_PASSWORD)
    await page.reload()
    await expect(page.getByText(email, { exact: true })).toBeVisible()

    await page.goto('/cart')
    await expect(page.getByRole('link', { name: 'Корзина, товаров: 1' })).toBeVisible()
  })

  await test.step('выходит из аккаунта', async () => {
    await page.goto('/account')
    await page.getByRole('button', { name: 'Выйти из аккаунта' }).click()
    await expect(page.getByRole('link', { name: 'Войти' })).toBeVisible()

  })
})
