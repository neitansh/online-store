import { expect, test } from '@playwright/test'

import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, uniqueEmail } from './env'
import {
  addToCartApi,
  checkoutApi,
  getFirstInStockProduct,
  loginViaUi,
  registerApiSession,
} from './helpers'

test('сценарий 2: администратор управляет товарами, пользователями, заказами и статистикой', async ({
  page,
}) => {
  const buyerEmail = uniqueEmail('e2e-admin-buyer')
  const buyer = await registerApiSession(buyerEmail)
  const product = await getFirstInStockProduct(buyer.context)
  await addToCartApi(buyer, product.id, 1)
  const order = await checkoutApi(buyer, `e2e-admin-order-${Date.now()}`)

  await loginViaUi(page, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD)

  await test.step('открывает административную панель и статистику', async () => {
    await page.getByRole('link', { name: 'Админка' }).click()
    await expect(page.getByRole('heading', { name: 'Админ-панель' })).toBeVisible()
    await expect(page.getByText('Пользователи', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Выручка', { exact: true })).toBeVisible()
  })

  const productName = `E2E товар ${Date.now()}`

  await test.step('создаёт товар', async () => {
    await page.goto('/admin/products/create')
    await page.getByLabel('Название').fill(productName)
    await page.getByLabel('Описание').fill('Товар, созданный в E2E-сценарии.')
    await page.getByLabel('Цена, ₽').fill('1990.00')
    await page.getByLabel('Остаток на складе').fill('3')
    await page.getByRole('button', { name: /Создать товар/ }).click()

    await expect(page).toHaveURL('/admin/products')
    await expect(page.getByRole('listitem').filter({ hasText: productName })).toBeVisible()
  })

  await test.step('редактирует товар и проверяет публичный каталог', async () => {
    await page
      .getByRole('listitem')
      .filter({ hasText: productName })
      .getByRole('link', { name: 'Изменить' })
      .click()
    await expect(page.getByRole('heading', { name: 'Редактирование товара' })).toBeVisible()

    await page.getByLabel('Цена, ₽').fill('2490.00')
    await page.getByRole('button', { name: /Сохранить изменения/ }).click()
    await expect(page).toHaveURL('/admin/products')

    await page.goto(`/products?q=${encodeURIComponent(productName)}`)
    await expect(page.getByRole('heading', { name: productName })).toBeVisible()
    await expect(page.getByText(/2\s*490,00/).first()).toBeVisible()
  })

  await test.step('просматривает пользователей и меняет роль', async () => {
    await page.goto('/admin/users')
    const row = page.getByRole('listitem').filter({ hasText: buyerEmail })
    await expect(row).toBeVisible()
    const roleSelect = row.getByLabel(`Роль пользователя ${buyerEmail}`)
    await roleSelect.click()
    await page.getByRole('option', { name: 'ADMIN', exact: true }).click()
    await row.getByRole('button', { name: 'Применить' }).click()
    await expect(roleSelect).toContainText('ADMIN')
  })

  await test.step('просматривает заказы и меняет статус', async () => {
    await page.goto('/admin/orders')
    const row = page.getByRole('listitem').filter({ hasText: order.id })
    await expect(row).toBeVisible()
    await row.getByLabel(`Новый статус заказа ${order.id}`).click()
    await page.getByRole('option', { name: 'Оплачен', exact: true }).click()
    await row.getByRole('button', { name: 'Применить' }).click()
    await expect(row.getByText('Оплачен')).toBeVisible()
  })

  await test.step('видит обновлённую статистику', async () => {
    await page.goto('/admin')
    await expect(page.getByText('Выручка', { exact: true })).toBeVisible()
    const revenueCard = page.locator('dl > div').filter({ hasText: 'Выручка' })
    await expect(revenueCard.locator('dd')).not.toHaveText('—')
  })

  await buyer.context.dispose()
})
