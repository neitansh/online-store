import { chromium } from '@playwright/test'
import path from 'node:path'
const BASE = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:8081'
const OUT = path.resolve('docs/otchet-po-praktike/screenshots')
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ru-RU', isMobile: true, hasTouch: true })
const page = await ctx.newPage()
page.setDefaultTimeout(30000)
const settle = async (ms = 700) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.evaluate(() => document.fonts?.ready).catch(() => {}); await page.waitForTimeout(ms) }
await page.goto(BASE + '/'); await settle(900); await page.screenshot({ path: path.join(OUT, '16-mobile-home.png') })
await page.goto(BASE + '/products'); await page.locator('article').first().waitFor(); await settle(700); await page.screenshot({ path: path.join(OUT, '17-mobile-catalog.png') })
await page.locator('article').first().getByRole('link').first().click(); await page.waitForURL(/\/products\/[0-9a-f-]{36}$/); await settle(700); await page.screenshot({ path: path.join(OUT, '18-mobile-product.png') })
await browser.close()
console.log('mobile screenshots done')
