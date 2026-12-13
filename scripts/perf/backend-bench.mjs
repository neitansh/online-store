import { randomUUID } from 'node:crypto'

const BASE = process.env['BASE_URL'] ?? 'http://127.0.0.1:3002/api/v1'
const ORIGIN = process.env['ORIGIN'] ?? 'http://localhost:5173'
const ADMIN_EMAIL = process.env['ADMIN_EMAIL'] ?? ''
const ADMIN_PASSWORD = process.env['ADMIN_PASSWORD'] ?? ''
const USER_PASSWORD = `Perf-${randomUUID()}aA1!`
const RUN = process.env['RUN_ID'] ?? String(Date.now())

function createSession() {
  const cookies = new Map()
  let csrfToken = null

  function updateCookies(response) {
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';')
      if (!pair) continue
      const separator = pair.indexOf('=')
      if (separator < 1) continue
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1))
    }
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers)
    const cookie = [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ')
    if (cookie) headers.set('cookie', cookie)
    if (csrfToken && options.method && options.method !== 'GET') {
      headers.set('x-csrf-token', csrfToken)
    }
    if (options.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json')
    }
    const response = await fetch(`${BASE}${path}`, { ...options, headers })
    updateCookies(response)
    return response
  }

  async function ensureCsrf() {
    if (csrfToken) return
    const response = await request('/auth/csrf')
    if (!response.ok) throw new Error(`csrf ${response.status}`)
    const body = await response.json()
    csrfToken = body.data.csrfToken
  }

  async function json(path, options = {}) {
    const response = await request(path, options)
    const body = await response.json()
    if (!response.ok) {
      throw new Error(`${options.method ?? 'GET'} ${path}: ${response.status} ${JSON.stringify(body)}`)
    }
    return body.data
  }

  async function register(email) {
    await ensureCsrf()
    return json('/auth/register', {
      method: 'POST',
      headers: { origin: ORIGIN },
      body: JSON.stringify({ email, password: USER_PASSWORD }),
    })
  }

  async function login(email, password) {
    await ensureCsrf()
    return json('/auth/login', {
      method: 'POST',
      headers: { origin: ORIGIN },
      body: JSON.stringify({ email, password }),
    })
  }

  async function logout() {
    await ensureCsrf()
    return json('/auth/logout', { method: 'POST', headers: { origin: ORIGIN } })
  }

  return { request, json, ensureCsrf, register, login, logout, cookies }
}

function percentile(values, ratio) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)]
}

function stats(values) {
  if (values.length === 0) return { count: 0, min: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 }
  const sum = values.reduce((total, value) => total + value, 0)
  return {
    count: values.length,
    min: Math.round(Math.min(...values) * 100) / 100,
    mean: Math.round((sum / values.length) * 100) / 100,
    p50: Math.round(percentile(values, 0.5) * 100) / 100,
    p95: Math.round(percentile(values, 0.95) * 100) / 100,
    p99: Math.round(percentile(values, 0.99) * 100) / 100,
    max: Math.round(Math.max(...values) * 100) / 100,
  }
}

async function timed(fn) {
  const start = performance.now()
  await fn()
  return performance.now() - start
}

async function sequential(label, fn, iterations = 20) {
  for (let i = 0; i < 2; i += 1) await fn()
  const samples = []
  for (let i = 0; i < iterations; i += 1) samples.push(await timed(fn))
  return { label, ...stats(samples) }
}

async function concurrent(label, fn, total = 200, concurrency = 20) {
  for (let i = 0; i < 5; i += 1) await fn()
  const samples = []
  let next = 0
  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= total) return
      samples.push(await timed(fn))
    }
  })
  const startedAt = performance.now()
  await Promise.all(workers)
  const durationMs = performance.now() - startedAt
  return {
    label,
    ...stats(samples),
    throughputRps: Math.round((samples.length / durationMs) * 10000) / 10,
    durationMs: Math.round(durationMs),
  }
}

const results = { startedAt: new Date().toISOString(), base: BASE, endpoints: {}, concurrency: {}, admin: null }

const user = createSession()
const email = `perf-${RUN}@example.test`
await user.register(email)
results.endpoints.register = await sequential('POST /auth/register', async () => {
  const session = createSession()
  await session.register(`perf-register-${RUN}-${Math.random().toString(16).slice(2)}@example.test`)
}, 1)
results.endpoints.login = await sequential('POST /auth/login', () => user.login(email, USER_PASSWORD), 10)
results.endpoints.me = await sequential('GET /auth/me', () => user.json('/auth/me'), 20)
results.endpoints.health = await sequential('GET /health', () => user.json('/health'), 50)
results.endpoints.products = await sequential('GET /products', () => user.json('/products?limit=12'), 30)

const products = await user.json('/products?limit=12')
const productIds = products.items.filter((item) => item.stock >= 10).slice(0, 8).map((item) => item.id)
const productId = productIds[0]
results.endpoints.product = await sequential('GET /products/:id', () => user.json(`/products/${productId}`), 30)
results.endpoints.cart = await sequential('GET /cart', () => user.json('/cart'), 30)

results.endpoints.addCartItem = await sequential('POST /cart/items', async () => {
  await user.json('/cart/items', {
    method: 'POST',
    headers: { origin: ORIGIN },
    body: JSON.stringify({ productId: productIds[Math.floor(Math.random() * productIds.length)], quantity: 1 }),
  })
}, 10)

await user.json('/cart/items', {
  method: 'POST',
  headers: { origin: ORIGIN },
  body: JSON.stringify({ productId: productIds[1], quantity: 1 }),
})

const orderKey = `perf-${RUN}-${Date.now()}`
const checkoutStarted = performance.now()
const order = await user.json('/orders', {
  method: 'POST',
  headers: { origin: ORIGIN, 'idempotency-key': orderKey },
  body: JSON.stringify({}),
})
const checkoutMs = performance.now() - checkoutStarted
results.endpoints.checkout = {
  label: 'POST /orders',
  ...stats([checkoutMs]),
  orderId: order.order?.id,
}
results.endpoints.orders = await sequential('GET /orders', () => user.json('/orders'), 20)

results.concurrency.products = await concurrent('GET /products concurrent', () => user.json('/products?limit=12'), 200, 20)
results.concurrency.health = await concurrent('GET /health concurrent', () => user.json('/health'), 100, 10)

const admin = createSession()
try {
  await admin.login(ADMIN_EMAIL, ADMIN_PASSWORD)
  results.admin = {
    users: await sequential('GET /admin/users', () => admin.json('/admin/users'), 20),
    stats: await sequential('GET /admin/stats', () => admin.json('/admin/stats'), 20),
  }
} catch (error) {
  results.admin = { error: error instanceof Error ? error.message : String(error) }
}

console.log(JSON.stringify(results, null, 2))
