import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'

const BASE = process.env.DEMO_BASE_URL ?? 'http://localhost:5173'
const MODE = process.argv[2] ?? 'desktop'
const USER = { email: 'user@example.com', password: 'user12345678' }
const ADMIN = { email: 'admin@example.com', password: 'admin12345678' }
const DEMO_PRODUCT = 'AMD Ryzen 5 9600X'
const DEMO_PRODUCT_DESC =
  '6 ядер Zen 5 с высокой однопоточной производительностью и умеренным теплопакетом. Для игр и повседневной работы.'
const STATE_FILE = '/tmp/gigatool/pcstore-video/openscreen-order.json'

const sleep = (ms = 500) => new Promise((r) => setTimeout(r, ms))

function xdo(args) {
  execFileSync('xdotool', args, { env: { ...process.env, DISPLAY: ':0' }, stdio: 'ignore' })
}

let offset = { x: 0, y: 0 }
let cur = { x: 900, y: 500 }
let orderId = ''

async function updateOffset(page) {
  if (MODE === 'mobile') {
    offset = {
      x: Number(process.env.MOBILE_OFFSET_X ?? 745),
      y: Number(process.env.MOBILE_OFFSET_Y ?? 86),
    }
    return
  }
  const m = await page.evaluate(() => ({
    iw: innerWidth,
    ih: innerHeight,
    ow: outerWidth,
    oh: outerHeight,
    sx: screenX,
    sy: screenY,
  }))
  offset = {
    x: Math.round(m.sx + (m.ow - m.iw) / 2),
    y: Math.round(m.sy + (m.oh - m.ih)),
  }
}

async function moveMouse(x, y, duration = 600) {
  const steps = Math.max(14, Math.round(duration / 28))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    const nx = Math.round(cur.x + (x - cur.x) * eased)
    const ny = Math.round(cur.y + (y - cur.y) * eased)
    xdo(['mousemove', String(nx), String(ny)])
    await sleep(28 + (i % 5 === 0 ? 10 : 0))
  }
  cur = { x, y }
}

async function smoothScroll(page, dy, duration = 750) {
  const steps = Math.max(10, Math.round(duration / 24))
  let sent = 0
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    const target = Math.round(dy * eased)
    const delta = target - sent
    sent = target
    if (delta !== 0) await page.mouse.wheel(0, delta)
    await sleep(24 + (i % 4 === 0 ? 9 : 0))
  }
  await sleep(220)
}

async function elementBox(locator) {
  return locator
    .evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    })
    .catch(() => null)
}

async function ensureVisibleSmooth(page, locator) {
  await locator.waitFor({ state: 'attached', timeout: 20000 })
  for (let attempt = 0; attempt < 40; attempt++) {
    const box = await elementBox(locator)
    const info = await page.evaluate(() => ({ vh: window.innerHeight, sy: window.scrollY }))
    if (box && box.w > 0 && box.h > 0) {
      const topOk = box.y >= 95 || info.sy <= 1
      const bottomOk = box.y + box.h <= info.vh - 90
      if (topOk && bottomOk) return
      if (!bottomOk) {
        const dy = Math.min(320, Math.max(90, box.y - (info.vh / 2 - box.h / 2)))
        await smoothScroll(page, dy, 520)
      } else if (!topOk) {
        const dy = -Math.min(320, Math.max(90, box.y - 130))
        await smoothScroll(page, dy, 480)
      }
    } else {
      await smoothScroll(page, 140, 320)
    }
    await sleep(180)
  }
}

async function realClick(locator, opts = {}) {
  const pause = opts.pause ?? 900
  const move = opts.move ?? 600
  const page = opts.page
  if (!opts.noScroll && page) await ensureVisibleSmooth(page, locator)
  else await locator.waitFor({ state: 'attached', timeout: 20000 })
  const box = await elementBox(locator)
  if (!box || box.w <= 0 || box.h <= 0) throw new Error('Element has no visible box')
  const x = Math.round(offset.x + box.x + box.w / 2)
  const y = Math.round(offset.y + box.y + box.h / 2)
  await moveMouse(x, y, move)
  await sleep(350)
  xdo(['click', '1'])
  await sleep(pause)
}

async function clearField(page, locator) {
  await realClick(locator, { page, pause: 380, move: 420 })
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Backspace')
  await sleep(220)
}

async function typeSlow(page, locator, text, delay = 85, pause = 600, opts = {}) {
  await realClick(locator, { page, pause: 420, move: 480, ...opts })
  await locator.fill('').catch(() => {})
  await sleep(220)
  for (const ch of text) {
    await page.keyboard.type(ch)
    await sleep(delay + (Math.random() < 0.25 ? 35 : 0))
  }
  await sleep(pause)
}

async function wheelHuman(page, dy, pause = 700) {
  await smoothScroll(page, dy, 1150)
  await sleep(pause)
}

async function addressBarGo(page, url) {
  execFileSync('wl-copy', [url], { env: process.env, stdio: 'ignore' })
  await sleep(250)
  xdo(['mousemove', '960', '90'])
  await sleep(300)
  xdo(['key', '--clearmodifiers', 'ctrl+l'])
  await sleep(600)
  xdo(['key', '--clearmodifiers', 'ctrl+v'])
  await sleep(700)
  xdo(['key', 'Return'])
  await sleep(1800)
  await page.waitForLoadState('networkidle').catch(() => {})
  await sleep(900)
}

async function headerLink(page, name, opts = {}) {
  return page.locator('header').getByRole('link', { name, exact: opts.exact ?? true }).first()
}

async function clickHeader(page, name, opts = {}) {
  await realClick(await headerLink(page, name, opts), { page, noScroll: true, ...opts })
}

async function clickLogo(page) {
  await clickHeader(page, 'PC STORE — на главную')
  await page.waitForURL(BASE + '/', { timeout: 10000 }).catch(() => {})
  await sleep(900)
}

async function clickCartHeader(page) {
  const cartLink = page.locator('header a[title="Корзина"]').first()
  await realClick(cartLink, { page, noScroll: true })
  await page.waitForURL('**/cart', { timeout: 12000 })
  await sleep(950)
}

async function loginOnLoginPage(page, account) {
  await typeSlow(page, page.getByLabel('Email'), account.email, 78)
  await typeSlow(page, page.getByLabel(/^Пароль/).first(), account.password, 78)
  await realClick(page.getByRole('button', { name: /Войти/ }), { page, pause: 1300 })
  await page.waitForURL(BASE + '/', { timeout: 15000 })
  await sleep(1000)
}

async function desktopLogin(page, account) {
  await clickHeader(page, 'Войти')
  await page.waitForURL('**/auth/login', { timeout: 10000 })
  await sleep(900)
  await loginOnLoginPage(page, account)
}

async function desktopLogout(page) {
  const acc = page.locator('header a[href="/account"]').first()
  if (await acc.count()) {
    await realClick(acc, { page, noScroll: true })
    await page.waitForURL('**/account', { timeout: 10000 }).catch(() => {})
    await sleep(900)
  }
  await realClick(page.getByRole('button', { name: /Выйти из аккаунта/ }), { page, pause: 1300 })
  await page.waitForURL(BASE + '/', { timeout: 12000 }).catch(() => {})
  await sleep(1000)
}

async function openMobileMenu(page) {
  const btn = page.getByRole('button', { name: 'Открыть меню' })
  if (await btn.count()) {
    await realClick(btn, { page, noScroll: true, pause: 700 })
  }
}

async function mobileMenuLink(page, name, exact = true) {
  await openMobileMenu(page)
  const menu = page.locator('#mobile-nav')
  await realClick(menu.getByRole('link', { name, exact }), { page, noScroll: true, pause: 900 })
}

async function mobileLogin(page, account) {
  await mobileMenuLink(page, 'Войти')
  await page.waitForURL('**/auth/login', { timeout: 10000 })
  await sleep(900)
  await loginOnLoginPage(page, account)
}

async function mobileLogout(page) {
  await mobileMenuLink(page, 'Аккаунт')
  await page.waitForURL('**/account', { timeout: 10000 })
  await sleep(900)
  await realClick(page.getByRole('button', { name: /Выйти из аккаунта/ }), { page, pause: 1300 })
  await page.waitForURL(BASE + '/', { timeout: 12000 }).catch(() => {})
  await sleep(1000)
}

async function catalogSearch(page, query) {
  const placeholder = MODE === 'mobile' ? 'Поиск' : 'Название или характеристика'
  const input = page.locator(`input[placeholder="${placeholder}"]`).first()
  await typeSlow(page, input, query, 85)
  const searchBtn =
    MODE === 'mobile'
      ? page.locator('#mobile-filters button[type="submit"]').first()
      : page.getByRole('button', { name: 'Найти' }).first()
  await realClick(searchBtn, { page, pause: 1100 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await sleep(900)
}

async function openCard(page, name) {
  const link = page.getByRole('link', { name: `Открыть ${name}`, exact: true }).first()
  await realClick(link, { page, pause: 1000 })
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/, { timeout: 15000 })
  await sleep(1000)
}

async function addCurrentProduct(page) {
  await realClick(page.getByRole('button', { name: 'В корзину' }).first(), { page, pause: 1300 })
}

async function saveOrderId() {
  await fs.mkdir('/tmp/gigatool/pcstore-video', { recursive: true })
  await fs.writeFile(STATE_FILE, JSON.stringify({ orderId }), 'utf8')
}

async function loadOrderId() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    if (typeof parsed.orderId === 'string') orderId = parsed.orderId
  } catch {}
}

async function partDesktopUser(page) {
  await page.getByRole('heading', { level: 1 }).waitFor()
  await sleep(1400)
  await wheelHuman(page, 560, 700)
  await wheelHuman(page, -560, 600)

  await clickHeader(page, 'Комплектующие')
  await page.waitForURL('**/products', { timeout: 12000 })
  await sleep(1000)
  await page.locator('article').first().waitFor()
  await wheelHuman(page, 460, 600)
  await wheelHuman(page, -300, 450)

  await catalogSearch(page, 'VECTOR')
  await wheelHuman(page, 280, 450)
  const search = page.locator('input[placeholder="Название или характеристика"]').first()
  await clearField(page, search)
  await page.keyboard.press('Enter')
  await page.waitForLoadState('networkidle').catch(() => {})
  await sleep(1000)

  const gpu = page.getByRole('button', { name: /Видеокарты/ }).first()
  if (await gpu.count()) await realClick(gpu, { page })
  const sortBtn = page.getByRole('button', { name: 'Сортировка' }).first()
  if (await sortBtn.count()) {
    await realClick(sortBtn, { page, pause: 550 })
    await realClick(page.getByRole('option', { name: 'Сначала дешёвые', exact: true }), { page })
  }
  const stock = page.getByText('Только в наличии').first()
  if (await stock.count()) await realClick(stock, { page })
  const reset = page.getByRole('button', { name: /Сбросить фильтры/ }).first()
  if (await reset.count()) await realClick(reset, { page })
  const next = page.getByRole('button', { name: 'Следующая страница' }).first()
  if ((await next.count()) && (await next.isEnabled())) {
    await realClick(next, { page })
    const prev = page.getByRole('button', { name: 'Предыдущая страница' }).first()
    if (await prev.count()) await realClick(prev, { page })
  }

  await page.locator('article').first().waitFor()
  await wheelHuman(page, -250, 500)
  const firstCard = page.locator('article').first().getByRole('link').first()
  await realClick(firstCard, { page, pause: 1000 })
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/, { timeout: 15000 })
  await sleep(1000)
  await page.getByRole('heading', { level: 1 }).waitFor()
  await wheelHuman(page, 420, 600)
  await wheelHuman(page, -320, 450)

  await clickHeader(page, 'Войти')
  await page.waitForURL('**/auth/login', { timeout: 10000 })
  await sleep(900)
  await realClick(page.getByRole('link', { name: 'Создать', exact: true }), { page, pause: 1000 })
  await page.waitForURL('**/auth/register', { timeout: 10000 })
  await sleep(900)

  await typeSlow(page, page.getByLabel('Email'), USER.email, 78)
  await typeSlow(page, page.getByLabel(/^Пароль/).first(), USER.password, 78)
  await typeSlow(page, page.getByLabel('Повторите пароль').first(), 'user12345678?', 85)
  await realClick(page.getByRole('button', { name: /Создать аккаунт/ }), { page, pause: 1100 })
  await clearField(page, page.getByLabel('Повторите пароль').first())
  await typeSlow(page, page.getByLabel('Повторите пароль').first(), USER.password, 85)
  await realClick(page.getByRole('button', { name: /Создать аккаунт/ }), { page, pause: 1300 })
  await page.waitForURL(BASE + '/', { timeout: 15000 })
  await sleep(1100)

  await clickHeader(page, USER.email)
  await page.waitForURL('**/account', { timeout: 10000 })
  await sleep(1100)
  await desktopLogout(page)
  await desktopLogin(page, USER)

  await clickHeader(page, USER.email)
  await page.waitForURL('**/account', { timeout: 10000 })
  await sleep(900)
  await clickLogo(page)

  await clickHeader(page, 'Комплектующие')
  await page.waitForURL('**/products', { timeout: 12000 })
  await sleep(900)
  await catalogSearch(page, 'VECTOR 1')
  await openCard(page, 'VECTOR 1')
  await wheelHuman(page, 280, 450)
  await addCurrentProduct(page)

  await clickHeader(page, 'Комплектующие')
  await page.waitForURL('**/products', { timeout: 12000 })
  await sleep(900)
  await catalogSearch(page, DEMO_PRODUCT)
  await openCard(page, DEMO_PRODUCT)
  await wheelHuman(page, 280, 450)
  await addCurrentProduct(page)

  await clickCartHeader(page)
  await page.getByRole('heading', { name: 'Корзина' }).waitFor()
  await sleep(800)
  await wheelHuman(page, 260, 450)
  await realClick(page.getByRole('button', { name: /Увеличить количество/ }).first(), { page })
  const del = page.getByRole('button', { name: 'Удалить' })
  if ((await del.count()) > 1) await realClick(del.last(), { page })
  await wheelHuman(page, 260, 450)

  await realClick(page.getByRole('link', { name: /Оформить заказ/ }), { page, pause: 1100 })
  await page.waitForURL('**/checkout', { timeout: 12000 })
  await sleep(1000)
  await wheelHuman(page, 240, 450)
  await realClick(page.getByRole('button', { name: /Подтвердить заказ/ }), { page, pause: 1400 })
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 15000 })
  await sleep(1100)
  orderId = new URL(page.url()).pathname.split('/').pop() ?? ''
  await saveOrderId()
  await page.getByRole('heading', { name: /^Заказ/ }).waitFor()
  await sleep(800)
  await wheelHuman(page, 300, 450)
  await realClick(page.getByRole('link', { name: /Все заказы/ }), { page, pause: 1100 })
  await page.waitForURL('**/orders', { timeout: 12000 })
  await sleep(900)
  await wheelHuman(page, 220, 400)
  const openLink = page.getByRole('link', { name: /Открыть/ }).first()
  if (await openLink.count()) {
    await realClick(openLink, { page, pause: 1000 })
    await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 12000 }).catch(() => {})
    await sleep(900)
    await wheelHuman(page, 280, 450)
  }

  await clickHeader(page, USER.email)
  await page.waitForURL('**/account', { timeout: 12000 })
  await sleep(1000)
  await wheelHuman(page, 240, 450)

  await addressBarGo(page, BASE + '/admin')
  await page.waitForURL('**/403', { timeout: 10000 }).catch(() => {})
  await sleep(1300)
  const toAccount = page.getByRole('link', { name: 'В аккаунт' })
  if (await toAccount.count()) {
    await realClick(toAccount, { page, pause: 1000 })
    await page.waitForURL('**/account', { timeout: 10000 }).catch(() => {})
    await sleep(900)
  }
  await realClick(page.getByRole('button', { name: /Выйти из аккаунта/ }), { page, pause: 1300 })
  await page.waitForURL(BASE + '/', { timeout: 12000 }).catch(() => {})
  await sleep(1000)
}

async function partDesktopAdmin(page) {
  await desktopLogin(page, ADMIN)
  await clickHeader(page, 'Админка')
  await page.waitForURL('**/admin', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Админ-панель' }).waitFor()
  await sleep(1000)
  await wheelHuman(page, 360, 550)
  await wheelHuman(page, -260, 450)

  await realClick(page.getByRole('link', { name: 'Товары', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/products', { timeout: 12000 })
  await sleep(900)
  await realClick(page.getByRole('link', { name: 'Новый товар' }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/products/create', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Новый товар' }).waitFor()
  await sleep(900)

  await typeSlow(page, page.getByLabel('Название'), DEMO_PRODUCT, 78)
  const cat = page.getByLabel('Категория')
  if (await cat.count()) {
    await realClick(cat, { page, pause: 500 })
    const opt = page.getByRole('option', { name: 'Процессоры', exact: true })
    if (await opt.count()) await realClick(opt, { page })
  }
  await typeSlow(page, page.getByLabel('Описание'), DEMO_PRODUCT_DESC, 55)
  await typeSlow(page, page.getByLabel('Цена, ₽'), '24990.00', 75)
  await typeSlow(page, page.getByLabel('Остаток на складе'), '15', 85)
  await wheelHuman(page, 240, 350)
  await realClick(page.getByRole('button', { name: /Создать товар/ }), { page, pause: 1300 })
  await page.waitForURL('**/admin/products', { timeout: 12000 })
  await sleep(1000)

  const rowCreated = page.getByRole('listitem').filter({ hasText: DEMO_PRODUCT }).first()
  await realClick(rowCreated.getByRole('link', { name: 'Изменить' }), { page, pause: 1100 })
  await page.getByRole('heading', { name: 'Редактирование товара' }).waitFor()
  await sleep(900)
  const price = page.getByLabel('Цена, ₽')
  await clearField(page, price)
  await typeSlow(page, price, '25990.00', 75)
  await wheelHuman(page, 260, 350)
  await realClick(page.getByRole('button', { name: /Сохранить изменения/ }), { page, pause: 1300 })
  await page.waitForURL('**/admin/products', { timeout: 12000 })
  await sleep(1000)

  const rowEdited = page.getByRole('listitem').filter({ hasText: DEMO_PRODUCT }).first()
  await realClick(rowEdited.getByRole('button', { name: 'Удалить' }), { page, pause: 600 })
  await realClick(page.getByRole('button', { name: 'Точно удалить' }), { page, pause: 1100 })

  await realClick(page.getByRole('link', { name: 'Пользователи', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/users', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Пользователи' }).waitFor()
  await sleep(900)
  const roleRow = page.getByRole('listitem').filter({ hasText: USER.email }).first()
  const roleSelect = roleRow.getByLabel(`Роль пользователя ${USER.email}`)
  await realClick(roleSelect, { page, pause: 550 })
  await realClick(page.getByRole('option', { name: 'ADMIN', exact: true }), { page })
  await realClick(roleRow.getByRole('button', { name: 'Применить' }), { page })
  await sleep(400)
  await realClick(roleSelect, { page, pause: 550 })
  await realClick(page.getByRole('option', { name: 'USER', exact: true }), { page })
  await realClick(roleRow.getByRole('button', { name: 'Применить' }), { page })
  await sleep(500)

  await realClick(page.getByRole('link', { name: 'Заказы', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/orders', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Заказы' }).waitFor()
  await sleep(900)
  await loadOrderId()
  if (orderId) {
    const orderRow = page.getByRole('listitem').filter({ hasText: orderId }).first()
    const statusSelect = orderRow.getByLabel(`Новый статус заказа ${orderId}`)
    if (await statusSelect.count()) {
      await realClick(statusSelect, { page, pause: 550 })
      const paid = page.getByRole('option', { name: 'Оплачен', exact: true })
      if (await paid.count()) {
        await realClick(paid, { page })
        await realClick(orderRow.getByRole('button', { name: 'Применить' }), { page })
      }
    }
  }
  await realClick(page.getByRole('link', { name: 'Обзор', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin', { timeout: 12000 })
  await sleep(800)
  await wheelHuman(page, 260, 450)
}

async function partMobileUser(page) {
  await sleep(1000)
  await wheelHuman(page, 420, 550)
  await wheelHuman(page, -420, 450)
  await mobileMenuLink(page, 'Комплектующие')
  await page.waitForURL('**/products', { timeout: 12000 })
  await sleep(900)
  await page.locator('article').first().waitFor()
  await wheelHuman(page, 420, 600)
  await wheelHuman(page, -280, 450)

  await catalogSearch(page, DEMO_PRODUCT)
  await openCard(page, DEMO_PRODUCT)
  await wheelHuman(page, 380, 550)
  await wheelHuman(page, -280, 400)

  await mobileLogin(page, USER)
  await openMobileMenu(page)
  await mobileMenuLink(page, 'Комплектующие')
  await page.waitForURL('**/products', { timeout: 12000 })
  await sleep(900)
  await catalogSearch(page, DEMO_PRODUCT)
  await openCard(page, DEMO_PRODUCT)
  await wheelHuman(page, 260, 450)
  await addCurrentProduct(page)

  await clickCartHeader(page)
  await page.getByRole('heading', { name: 'Корзина' }).waitFor()
  await sleep(800)
  await wheelHuman(page, 240, 450)
  await realClick(page.getByRole('button', { name: /Увеличить количество/ }).first(), { page })
  await wheelHuman(page, 260, 450)
  await realClick(page.getByRole('link', { name: /Оформить заказ/ }), { page, pause: 1100 })
  await page.waitForURL('**/checkout', { timeout: 12000 })
  await sleep(950)
  await wheelHuman(page, 240, 450)
  await realClick(page.getByRole('button', { name: /Подтвердить заказ/ }), { page, pause: 1400 })
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 15000 })
  await sleep(1000)
  await page.getByRole('heading', { name: /^Заказ/ }).waitFor()
  await sleep(800)
  await wheelHuman(page, 260, 450)
  await realClick(page.getByRole('link', { name: /Все заказы/ }), { page, pause: 1100 })
  await page.waitForURL('**/orders', { timeout: 12000 })
  await sleep(850)
  await wheelHuman(page, 200, 400)
  const openLink = page.getByRole('link', { name: /Открыть/ }).first()
  if (await openLink.count()) {
    await realClick(openLink, { page, pause: 1000 })
    await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 12000 }).catch(() => {})
    await sleep(850)
    await wheelHuman(page, 240, 450)
  }
  await mobileMenuLink(page, 'Аккаунт')
  await page.waitForURL('**/account', { timeout: 12000 })
  await sleep(900)
  await wheelHuman(page, 200, 400)
}

async function partMobileAdmin(page) {
  await realClick(page.getByRole('button', { name: /Выйти из аккаунта/ }), { page, pause: 1300 })
  await page.waitForURL(BASE + '/', { timeout: 12000 }).catch(() => {})
  await sleep(1000)
  await mobileLogin(page, ADMIN)
  await mobileMenuLink(page, 'Админка')
  await page.waitForURL('**/admin', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Админ-панель' }).waitFor()
  await sleep(900)
  await wheelHuman(page, 320, 550)
  await wheelHuman(page, -260, 450)

  await realClick(page.getByRole('link', { name: 'Товары', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/products', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Товары' }).waitFor()
  await sleep(900)
  await wheelHuman(page, 340, 600)
  await wheelHuman(page, -260, 450)
  const edit = page.getByRole('link', { name: 'Изменить' }).first()
  if (await edit.count()) {
    await realClick(edit, { page, pause: 1100 })
    await page.getByRole('heading', { name: 'Редактирование товара' }).waitFor()
    await sleep(900)
    await wheelHuman(page, 360, 600)
    await wheelHuman(page, -280, 450)
  }

  await realClick(page.getByRole('link', { name: 'Пользователи', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/users', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Пользователи' }).waitFor()
  await sleep(900)
  const row = page.getByRole('listitem').filter({ hasText: USER.email }).first()
  const roleSelect = row.getByLabel(`Роль пользователя ${USER.email}`)
  await realClick(roleSelect, { page, pause: 800 })
  await page.keyboard.press('Escape')
  await sleep(800)

  await realClick(page.getByRole('link', { name: 'Заказы', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin/orders', { timeout: 12000 })
  await page.getByRole('heading', { name: 'Заказы' }).waitFor()
  await sleep(800)
  await wheelHuman(page, 280, 500)
  await realClick(page.getByRole('link', { name: 'Обзор', exact: true }).first(), { page, pause: 1100 })
  await page.waitForURL('**/admin', { timeout: 12000 })
  await sleep(800)
  await wheelHuman(page, 240, 450)
}

const DESKTOP_ARGS = [
  '--ozone-platform=x11',
  '--kiosk',
  '--window-position=0,0',
  '--window-size=1920,1080',
  '--force-device-scale-factor=1',
  '--no-sandbox',
  '--disable-infobars',
  '--no-first-run',
  '--disable-session-crashed-bubble',
  '--hide-crash-restore-bubble',
]
const MOBILE_ARGS = [
  '--ozone-platform=x11',
  '--window-position=745,10',
  '--window-size=430,932',
  '--force-device-scale-factor=1',
  '--no-sandbox',
  '--disable-infobars',
  '--no-first-run',
  '--disable-session-crashed-bubble',
  '--hide-crash-restore-bubble',
]

async function main() {
  console.log('MODE', MODE, 'START', new Date().toISOString())
  if (MODE === 'desktop') {
    const browser = await chromium.launch({ headless: false, args: DESKTOP_ARGS })
    try {
      const ctx = await browser.newContext({ viewport: null, locale: 'ru-RU' })
      const page = await ctx.newPage()
      page.setDefaultTimeout(25000)
      await page.goto(BASE + '/', { waitUntil: 'networkidle' })
      await updateOffset(page)
      await partDesktopUser(page)
      await partDesktopAdmin(page)
    } finally {
      await browser.close().catch(() => {})
    }
  } else {
    const browser = await chromium.launch({ headless: false, args: MOBILE_ARGS })
    try {
      const ctx = await browser.newContext({
        viewport: { width: 430, height: 932 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
        locale: 'ru-RU',
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      })
      const page = await ctx.newPage()
      page.setDefaultTimeout(25000)
      await page.goto(BASE + '/', { waitUntil: 'networkidle' })
      await updateOffset(page)
      await partMobileUser(page)
      await partMobileAdmin(page)
    } finally {
      await browser.close().catch(() => {})
    }
  }
  console.log('MODE', MODE, 'DONE', new Date().toISOString())
}

main().catch((e) => {
  console.error('RECORD SCRIPT FAILED:', e)
  process.exit(1)
})
