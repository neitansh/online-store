# Online Store

Монорепозиторий интернет-магазина: Vue 3 + Vite на frontend, Express 5 + Prisma 7 на
backend, PostgreSQL 18, Docker Compose и Nginx. Реализован полный бизнес-цикл
интернет-магазина: аккаунты и сессии, каталог, серверная корзина, транзакционные
заказы с идемпотентностью, история и отмена, административная панель.

## Бизнес-возможности

- Регистрация/вход/выход, серверные сессии, восстановление сессии после reload.
- Каталог с серверной пагинацией, поиском и сортировкой; скрытые товары не публикуются.
- Корзина в PostgreSQL: добавление, количество, удаление, очистка, пересчёт Decimal.
- Оформление заказа в транзакции: проверка остатков, `FOR UPDATE`, snapshot цены и
  названия, очистка корзины, защита `Idempotency-Key`.
- История заказов и отмена с однократным возвратом остатков.
- Админка: CRUD/скрытие товаров, пользователи и роли, статусы заказов, статистика.
- Разграничение доступа USER/ADMIN и проверка владельца на каждом объектном запросе.
- Аудит административных действий и изменений статусов.

## Стек

| Слой | Технология | Версия |
|---|---|---|
| Runtime | Node.js LTS «Lithium» | 26.15 (Docker), локально 26.13.1 |
| Пакеты | pnpm | 12.29.0 |
| Frontend | Vue / Vue Router / Pinia | 3.5.47 / 5.7.1 / 4.1.0 |
| | Vite / TypeScript | 8.4.2 / 6.0.3 |
| | Tailwind CSS + `@tailwindcss/vite` | 4.3.5 |
| Backend | Express / Zod | 5.3.0 / 4.6.7 |
| | Prisma ORM / `@prisma/client` / `@prisma/adapter-pg` | 7.10.1 |
| | Argon2id / express-session | 0.45.2 / 1.19.0 |
| БД | PostgreSQL | 18.7 |
| Инфраструктура | Docker / Docker Compose | 29.10.1 / 5.8.1 |
| | Nginx | 1.31.11 |

Prisma 8 на декабрь 2026 — release candidate, поэтому используется стабильная 7.10.1.
TypeScript 7.0.2 не поддерживается `typescript-eslint` (peer `<6.1`), поэтому выбран
6.0.3 — версия официального шаблона `create-vite`.

## Требования

- Node.js >= 22.13, рекомендуется 26 LTS. Нативный `#/` использует Node.js Package
  Imports и проверен на Node 26.13/26.15.
- pnpm 12.29.0 (`corepack enable` или `npm i -g pnpm@12.29.0`)
- Docker Engine + Docker Compose v2

## Быстрый старт

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
# admin:create требует ADMIN_EMAIL/ADMIN_PASSWORD (12–128 символов).
# Без них команда завершится ошибкой; seed без SEED_ADMIN_* только предупреждает.
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='change-me-strong-password' pnpm admin:create
pnpm dev
```

`admin:create` не принимает пароль аргументом (он виден в истории shell), требует
12–128 символов и повышает существующего пользователя до `ADMIN`, не меняя ему пароль
без `ADMIN_UPDATE_PASSWORD=true`.

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001/api
- PostgreSQL: `127.0.0.1:5433` (порт 5432 часто занят системным PostgreSQL)

Vite проксирует `/api` на backend, поэтому в браузере используются относительные пути.

## Структура

```text
online-store/
├── apps/
│   ├── backend/
│   │   ├── prisma/               # schema.prisma, migrations, seed.ts, create-admin.ts
│   │   ├── prisma7.config.ts     # Prisma 7 config
│   │   ├── src/
│   │   │   ├── api/v1/           # endpoint-файлы = URL
│   │   │   ├── routes/           # file-router + монтирование
│   │   │   ├── lib/              # http-envelope, errors, logger, request-context
│   │   │   ├── services/         # бизнес-логика
│   │   │   ├── repositories/     # Prisma-запросы
│   │   │   ├── models/           # доменные типы и Zod-схемы
│   │   │   ├── middleware/       # auth, roles, csrf, errors
│   │   │   ├── database/         # PrismaClient + pg Pool
│   │   │   ├── config/           # валидация env
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   ├── test/                 # vitest + supertest
│   │   ├── README.md             # backend: API, БД, запуск
│   │   └── Dockerfile
│   └── frontend/
│       ├── src/
│       │   ├── pages/            # файловые страницы
│       │   ├── components/
│       │   ├── router/           # createRouter + auto-routes
│       │   ├── stores/
│       │   ├── lib/              # единый Axios client
│       │   ├── services/         # типизированные API-сервисы
│       │   ├── types/
│       │   └── typed-router.d.ts # генерируется плагином
│       ├── README.md             # frontend: маршруты, API, сторы
│       └── vite.config.ts
├── packages/                     # будущие общие модули (пусто)
├── infra/nginx/                  # Dockerfile frontend, nginx.conf, HTTPS
├── compose.yaml                  # локально: PostgreSQL
├── compose.prod.yaml             # production: postgres + migrate + backend + nginx
├── eslint.config.js
├── tsconfig.base.json
└── pnpm-workspace.yaml
```

Пакеты: `@online-store/frontend`, `@online-store/backend`.

## Frontend: файловая маршрутизация

Используется официальный плагин Vue Router `vue-router/vite`. Плагин подключается
**до** `@vitejs/plugin-vue`, сканирует `src/pages` и генерирует маршруты и типы.

```ts
// apps/frontend/vite.config.ts
import VueRouter from 'vue-router/vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [
    VueRouter({ routesFolder: ['src/pages'], dts: './src/typed-router.d.ts' }),
    vue(),
  ],
})
```

```ts
// apps/frontend/src/router/index.ts
import { createRouter, createWebHistory } from 'vue-router'
import { routes, handleHotUpdate } from 'vue-router/auto-routes'

import { installGuards } from '@/router/guards'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

installGuards(router)

if (import.meta.hot) handleHotUpdate(router)
```

Ручной массив маршрутов не поддерживается. После создания файла в `src/pages`
маршрут появляется автоматически; HMR обновляет роутер без перезагрузки.

Основные маршруты (полный список — в `apps/frontend/README.md`):

| Файл | URL |
|---|---|
| `pages/index.vue` | `/` |
| `pages/products/index.vue` | `/products` |
| `pages/products/[id].vue` | `/products/:id` |
| `pages/cart.vue` | `/cart` |
| `pages/checkout.vue` | `/checkout` |
| `pages/account.vue` | `/account` |
| `pages/orders/index.vue` | `/orders` |
| `pages/orders/[id].vue` | `/orders/:id` |
| `pages/auth/login.vue` | `/auth/login` |
| `pages/auth/register.vue` | `/auth/register` |
| `pages/[...path].vue` | catch-all (404-страница) |

`typed-router.d.ts` генерируется автоматически, включён в `tsconfig.app.json`,
коммитится и не редактируется вручную. Для типизированных `useRoute()` и
`<route>`-блоков в tsconfig добавлены Volar-плагины Vue Router.

### Добавить страницу

1. Создайте `apps/frontend/src/pages/cart.vue` — маршрут `/cart` появится сам.
2. Для динамического параметра используйте `pages/products/[id].vue`.
3. Импортируйте внутренние модули через `@/`, например `@/stores/catalog`.
4. Запустите `pnpm --filter @online-store/frontend typecheck` и `build`.

## Backend: файловая маршрутизация

Каждый файл в `apps/backend/src/api` — endpoint. Loader (`src/routes/file-router.ts`)
рекурсивно обходит директорию, преобразует путь в URL и регистрирует экспортированные
HTTP-методы. Ручная регистрация в `routes/index.ts` отсутствует.

| Файл | URL |
|---|---|
| `api/v1/health.ts` | `/api/v1/health` |
| `api/v1/auth/me.ts` | `/api/v1/auth/me` |
| `api/v1/auth/login.ts` | `/api/v1/auth/login` |
| `api/v1/products/index.ts` | `/api/v1/products` |
| `api/v1/products/[id].ts` | `/api/v1/products/:id` |
| `api/v1/admin/users/index.ts` | `/api/v1/admin/users` |

Правила loader:

- `index.ts` → URL родительской директории, `[id].ts` → `:id`;
- экспортируются HTTP-методы (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`,
  `HEAD`), а также `middleware` и `validation`;
- `middleware` применяется ко всем методам файла, а `validation` задаёт Zod-схемы
  для `body`/`query`/`params`/`headers`;
- статические маршруты регистрируются раньше динамических;
- дубликаты `method + path`, конфликты `foo.ts` / `foo/index.ts` и небезопасные
  сегменты останавливают запуск с понятной ошибкой;
- файлы `_*.ts`, `*.test.ts`, `*.spec.ts`, `*.d.ts` и служебные модули игнорируются;
- путь API определяется от `import.meta.url` (`src/api` в dev, `dist/api` в prod).

### Добавить endpoint

```ts
// apps/backend/src/api/cart/index.ts
import type { RequestHandler } from 'express'
import { requireAuth } from '#/middleware/require-auth'

export const middleware = [requireAuth]

export const GET: RequestHandler = async (_req, res) => {
  res.json({ data: { items: [] } })
}

export const POST: RequestHandler = async (_req, res) => {
  res.status(201).json({ data: { created: true } })
}
```

Файл автоматически станет `/api/cart` с методами GET/POST. Бизнес-логика — в
`services/`, запросы к БД — в `repositories/`; endpoint остаётся тонким контроллером.

## Алиасы импортов

### Frontend: `@/`

`@/` указывает на `apps/frontend/src`. Настроен одновременно в:

- `vite.config.ts` — `resolve.alias`;
- `tsconfig.app.json` — `paths`;
- тестах (тот же Vite-конфиг).

```ts
import { useCatalogStore } from '@/stores/catalog'
import ProductCard from '@/components/ProductCard.vue'
```

### Backend: `#/`

`#/` — нативные Node.js Package Imports, а не только tsconfig:

```json
// apps/backend/package.json
"imports": {
  "#/*": {
    "types": "./src/*.ts",
    "development": "./src/*.ts",
    "default": "./dist/*.js"
  }
}
```

- dev: `NODE_OPTIONS=--conditions=development tsx watch src/server.ts` → `src`;
- production: `node dist/server.js` → `dist`;
- TypeScript: `baseUrl` + `paths: { "#/*": ["./src/*"] }`;
- импорты без расширения: `import { env } from '#/config/env'`.

Исключение — сгенерированный Prisma Client (`src/generated/prisma`), который
импортируется относительными путями и компилируется в `dist/generated`.

## Команды

| Команда | Действие |
|---|---|
| `pnpm dev` | frontend и backend параллельно |
| `pnpm build` | сборка обоих приложений |
| `pnpm lint` | ESLint (flat config, Vue + TS) |
| `pnpm typecheck` | `vue-tsc` + `tsc --noEmit` |
| `pnpm test` | vitest в обоих пакетах |
| `pnpm format` / `format:check` | Prettier |
| `pnpm db:generate` | Prisma Client |
| `pnpm db:migrate` | `prisma migrate dev` |
| `pnpm db:deploy` | `prisma migrate deploy` |
| `pnpm db:studio` | Prisma Studio |
| `pnpm db:seed` | идемпотентный seed товаров; ADMIN — только при `SEED_ADMIN_*` |
| `pnpm admin:create` | безопасное создание/повышение администратора из env |
| `pnpm test:e2e` | Playwright E2E (нужна отдельная БД и Chromium) |

## Переменные окружения

Локально используется корневой `.env` (пример — `.env.example`). Backend и Prisma
загружают первый существующий файл: корневой `../../.env` или локальный `.env`;
Vite читает корень через `envDir`.
В production переменные передаются контейнерам, `.env` в образы не копируется.

| Переменная | Назначение |
|---|---|
| `NODE_ENV`, `PORT`, `HOST` | режим и адрес backend (default `development`, `3001`, `0.0.0.0`) |
| `DATABASE_URL` | строка подключения Prisma/pg |
| `SESSION_SECRET` | секрет сессий, минимум 32 символа |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS` | cookie и TTL сессии |
| `SESSION_IDLE_TIMEOUT_MINUTES`, `SESSION_ABSOLUTE_TIMEOUT_HOURS` | idle/absolute timeout сессии |
| `COOKIE_SECURE` | `true` только при HTTPS |
| `CORS_ORIGIN` | разрешённый Origin для state-changing запросов |
| `TRUST_PROXY` | доверять `X-Forwarded-*` за Nginx |
| `LOG_LEVEL` | уровень Pino (`info` по умолчанию) |
| `BODY_LIMIT` | лимит JSON-тела вида `100kb`/`1mb` (default `100kb`) |
| `POSTGRES_*`, `POSTGRES_PORT` | параметры PostgreSQL для локального Compose |
| `POSTGRES_APP_USER`, `POSTGRES_APP_PASSWORD` | runtime-роль PostgreSQL в production |
| `NGINX_PORT` | внешний HTTP-порт production-Nginx (default `8081`) |
| `RATE_LIMIT_ENABLED` | включение rate limiter (default `true`) |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | общий лимит API (default 60 000 мс / 300) |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX` | лимит login/register (default 900 000 мс / 10) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | необязательный ADMIN при `db:seed` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_UPDATE_PASSWORD` | параметры `admin:create` |
| `VITE_API_BASE_URL` | зарезервирована; текущий frontend использует `/api/v1` |

Полный список производственных E2E-переменных (`E2E_BASE_URL`, `E2E_DATABASE_URL`,
`E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`) описан в разделе E2E.

Frontend получает только `VITE_*`; секреты в bundle не попадают.

## API v1

Все endpoint API находятся под `/api/v1/`; старые неверсионированные маршруты
удалены и возвращают JSON 404. Файловая структура `src/api/v1/**` определяет URL,
префикс `/api` задаётся при монтировании роутера в `app.ts`.

| Метод | Путь | Описание |
|---|---|---|
| GET | `/api/v1/health` | реальный `SELECT 1`; 200/503 |
| GET | `/api/v1/auth/csrf` | CSRF-cookie/токен |
| POST | `/api/v1/auth/register` | регистрация, Argon2id |
| POST | `/api/v1/auth/login` | вход, регенерация сессии |
| POST | `/api/v1/auth/logout` | выход |
| GET | `/api/v1/auth/me` | текущий пользователь из серверной сессии |
| GET | `/api/v1/profile` | профиль текущего пользователя |
| GET | `/api/v1/categories` | категории каталога |
| GET | `/api/v1/products` | активные товары; `limit`/`offset`/`q`/`sort`/`category`/`brand`/`minPrice`/`maxPrice`/`inStock` |
| GET | `/api/v1/products/:id` | товар или 404 |
| GET | `/api/v1/cart` | корзина текущего пользователя |
| POST | `/api/v1/cart/items` | добавить/увеличить позицию |
| PATCH | `/api/v1/cart/items/:id` | изменить количество |
| DELETE | `/api/v1/cart/items/:id` | удалить позицию |
| DELETE | `/api/v1/cart` | очистить корзину |
| GET | `/api/v1/orders` | история заказов с пагинацией |
| POST | `/api/v1/orders` | оформить заказ; обязателен `Idempotency-Key` |
| GET | `/api/v1/orders/:id` | заказ владельца или 404 |
| POST | `/api/v1/orders/:id/cancel` | отмена PENDING/PAID |
| POST | `/api/v1/admin/products` | создать товар (ADMIN) |
| PATCH/DELETE | `/api/v1/admin/products/:id` | изменить или скрыть товар (ADMIN) |
| GET | `/api/v1/admin/users` | пользователи (ADMIN) |
| PATCH | `/api/v1/admin/users/:id/role` | смена роли (ADMIN) |
| GET | `/api/v1/admin/orders`, `/api/v1/admin/orders/:id` | заказы (ADMIN) |
| PATCH | `/api/v1/admin/orders/:id/status` | переход статуса (ADMIN) |
| GET | `/api/v1/admin/stats` | статистика (ADMIN) |

### Единый контракт ответа

Успех:

```json
{
  "success": true,
  "data": { "id": "123" },
  "error": null,
  "meta": {
    "requestId": "f0b9a2c1-...",
    "timestamp": "2026-12-12T12:00:00.000Z",
    "pagination": null
  }
}
```

Ошибка:

```json
{
  "success": false,
  "data": null,
  "error": { "code": "NOT_FOUND", "message": "Маршрут не найден", "details": null },
  "meta": { "requestId": "...", "timestamp": "...", "pagination": null }
}
```

Ответы формируются только через `sendSuccess`, `sendCreated`, `sendPaginated` и
`sendError` из `src/lib/http.ts`; контроллеры не собирают JSON вручную. Пагинация:
`{ page, limit, total, totalPages, hasNextPage, hasPreviousPage }`.

### Error codes

`INVALID_JSON` 400, `VALIDATION_ERROR` 422, `UNAUTHENTICATED` 401, `FORBIDDEN` 403,
`NOT_FOUND` 404, `METHOD_NOT_ALLOWED` 405, `CONFLICT` 409, `PAYLOAD_TOO_LARGE` 413,
`UNSUPPORTED_MEDIA_TYPE` 415, `RATE_LIMITED` 429, `INTERNAL_SERVER_ERROR` 500,
`SERVICE_UNAVAILABLE` 503. Дополнительно CSRF: `CSRF_TOKEN_INVALID`,
`CSRF_ORIGIN_MISMATCH` и `CSRF_CROSS_SITE` (403). Бизнес-коды: `CART_EMPTY`,
`OUT_OF_STOCK`, `IDEMPOTENCY_CONFLICT`, `INVALID_ORDER_STATUS` (400/409).

`src/lib/errors.ts` нормализует ZodError, ошибки body-parser, Prisma (`P2002`, `P2003`,
`P2025`, `P1001`, `P1002`, `P2024`), Express-статусы и неизвестные исключения. Клиенту
не отдаются stack trace, SQL, connection string, имена внутренних модулей и тела ошибок.

### Request ID и логи

`requestId` middleware генерирует UUID до логгера, кладёт его в `res.locals`, `req.id`,
`AsyncLocalStorage` и заголовок `X-Request-ID`; тот же ID попадает в `meta.requestId` и
все записи Pino. Входящий клиентский `X-Request-ID` не используется.

Pino + pino-http пишут JSON в stdout/stderr. В development — pino-pretty (devDependency).
Логируются method, безопасный path без query, route, status, response time, requestId,
user ID при наличии. Request/response body не логируются. Redaction закрывает
`authorization`, `cookie`, `set-cookie`, password/hash, tokens, csrf, DATABASE_URL;
`serializeError` вычищает секреты из message/stack и не сериализует cause.

Найти инцидент: взять `X-Request-ID`/`meta.requestId` из ответа и искать в логах:

```bash
docker logs online-store-prod-backend-1 2>&1 | grep '<request-id>'
```

### Безопасность

Argon2id, express-session + PostgreSQL-store (таблица `session` из миграции),
HttpOnly/SameSite=Lax cookie, CSRF double-submit (`csrf_token` + `X-CSRF-Token`),
проверка Origin, серверные роли, проверка владельца заказа/корзины, блокировка
пользователя с инвалидацией сессии, idle/absolute timeout, отсутствие `passwordHash`
в ответах, rate limiting, Helmet/CSP в Nginx. Оформление заказа идемпотентно,
административные изменения пишутся в `audit_logs`.

### Frontend: Axios

Единственный HTTP-клиент — `apps/frontend/src/lib/api-client.ts`:

```ts
axios.create({
  baseURL: '/api/v1',
  timeout: 10_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
  xsrfCookieName: 'csrf_token',
  xsrfHeaderName: 'X-CSRF-Token',
  withXSRFToken: true,
})
```

Response interceptor проверяет envelope и нормализует любые ошибки в `ApiClientError`
(`status`, `code`, `message`, `requestId`, `details`, `isCanceled`, `isNetworkError`).
Отмена, timeout и network error различаются; rejected Promise не проглатывается;
глобальных retry нет. Сервисы `src/services/*.service.ts` вызывают `apiRequest<T>` и
возвращают типизированные данные. Компоненты не создают Axios-инстансы и не знают
baseURL. Для новых запросов добавляйте функцию в service, а не вызов в компонент.

Обработка ошибки в UI:

```ts
try {
  await fetchProducts()
} catch (error) {
  const apiError = toApiClientError(error)
  if (apiError.isCanceled) return
  showMessage(apiError.message)
  if (apiError.requestId) showRequestId(apiError.requestId)
}
```

Vite proxy и Nginx передают `/api/v1/...` без удаления/дублирования префикса.

## Rate limiting, body limits и Prisma

### Rate limiting

Установлен `express-rate-limit@8.7.6`. Общий лимит действует на `/api/v1/*`
(300 запросов / 60 с по умолчанию), отдельный строгий лимит — на
`/api/v1/auth/login` и `/api/v1/auth/register` (10 попыток / 15 мин).
`/api/v1/health` исключён из общего лимита, чтобы healthcheck не блокировался
трафиком. Значения настраиваются через `RATE_LIMIT_*` и `AUTH_RATE_LIMIT_*`.

Счётчики хранятся в PostgreSQL (`rate_limits`) через атомарный
`INSERT ... ON CONFLICT ... RETURNING`, поэтому лимит общий для нескольких
backend-инстансов. Ключ — `req.ip`; в production включён `TRUST_PROXY=true`,
Nginx передаёт реальный IP, а клиентский `X-Forwarded-For` не позволяет обойти
лимит. При превышении возвращается 429 с `RATE_LIMITED`, `X-Request-ID` и
`Retry-After`/`RateLimit` заголовками.

### Body limits и Content-Type

`express.json({ limit: env.BODY_LIMIT })` ограничивает JSON (по умолчанию `100kb`;
значение задаётся через `BODY_LIMIT`, например `1mb`). Для методов с телом
(`POST/PUT/PATCH`) guard требует `application/json` или `application/*+json`;
bodyless-запросы и GET не затрагиваются. Ошибки отдаются как
`PAYLOAD_TOO_LARGE` (413) и `UNSUPPORTED_MEDIA_TYPE` (415) в едином конверте,
без деталей body-parser.

### Prisma errors

Нормализуются `P2002`/`P2003`/`P2004`/`P2005`/`P2006`/`P2011`/`P2012`/`P2013`/
`P2014`/`P2019`/`P2020`/`P2023` → 409, `P2025` → 404,
`P1000`/`P1001`/`P1002`/`P1008`/`P1017`/`P2024` и `DatabaseNotReachable` → 503,
неизвестные/конфигурационные → 500 без раскрытия SQL и метаданных.

## База данных

Таблицы: `users`, `products`, `orders`, `order_items`, `cart`, `session`,
`idempotency_keys`, `audit_logs`, `rate_limits`.

- Деньги — `NUMERIC(12,2)` / Prisma `Decimal`.
- `order_items.price` — снапшот цены на момент заказа.
- Товары удаляются мягко (`is_active`); FK из `order_items` — `RESTRICT`.
- `cart` уникален по `(user_id, product_id)`; `idempotency_keys` — по `(user_id, key)`.
- `order_items.product_name_snapshot` сохраняет название на момент заказа.
- `audit_logs` фиксирует административные действия и отмены.
- CHECK-ограничения на цены, остатки и количество.
- Индексы по активности/названию товара, заказам, статусам, `session.expire`.

Миграции: `20261212112003_init`, `20261212122953_rate_limit`,
`20261212124618_user_is_blocked`, `20261212131441_shop_business_logic`,
`20261212143000_catalog_taxonomy`, `20261213150000_webp_product_images`.

## Docker

### Разработка

```bash
docker compose up -d postgres
docker compose ps
```

PostgreSQL 18.7, порт только `127.0.0.1:5433`, volume `online-store-postgres-data`,
healthcheck `pg_isready`. Данные сохраняются после перезапуска.

### Production

```bash
cp .env.production.example .env.production
# заполните POSTGRES_PASSWORD, POSTGRES_APP_PASSWORD и SESSION_SECRET
docker compose -f compose.prod.yaml --env-file .env.production up -d --build
docker compose -f compose.prod.yaml --env-file .env.production ps
```

Сервисы:

1. `postgres` — без публикации портов, volume, healthcheck.
2. `migrate` — one-shot `prisma migrate deploy`, `restart: "no"`.
3. `backend` — multi-stage runtime без dev-зависимостей; `package.json#imports`
   с `#/` и `dist` внутри образа; healthcheck через Node `fetch`.
4. `nginx` — собранный frontend, `/api/` → `backend:3001`, SPA `try_files`,
   gzip, security headers; наружу только `${NGINX_PORT:-8081}:80`.

Production-БД стартует пустой. Демо-товары и первый ADMIN создаются явно:

```bash
# опционально: демонстрационные товары
docker compose -f compose.prod.yaml --env-file .env.production run --rm migrate pnpm db:seed

# безопасный bootstrap администратора: пароль передаётся только через env
docker compose -f compose.prod.yaml --env-file .env.production run --rm \
  -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD='change-me-strong-password' \
  migrate pnpm admin:create
```

Пароль не передаётся аргументом CLI и не хранится в seed. Для существующего
пользователя команда меняет только роль; сброс пароля — явный
`ADMIN_UPDATE_PASSWORD=true`.

Проверка:

```bash
curl -i http://localhost:8081/
curl -i http://localhost:8081/api/v1/health
curl -i http://localhost:8081/products/42   # SPA fallback → 200 text/html
docker port online-store-prod-postgres-1    # пусто
```

Остановка: `docker compose -f compose.prod.yaml --env-file .env.production down`
(volume сохраняется; `down -v` удалит данные).

### HTTPS

TLS **не настроен**. В `infra/nginx/nginx.conf` есть закомментированный 443-блок,
инструкция — в `infra/nginx/README.md`. После установки сертификатов включите 443
и `COOKIE_SECURE=true`.

## Качество и проверки

- TypeScript strict + `noUncheckedIndexedAccess`, без `@ts-ignore`.
- ESLint flat config + Prettier.
- Backend: 599 тестов (25 файлов) — auth/CSRF/rate limit, каталог, корзина,
  транзакционные заказы, идемпотентность, конкурентная продажа последней единицы,
  отмена, BOLA, админка/роли/статистика, блокировка, логирование, валидация и
  ошибки Prisma.
- Frontend: 59 тестов (8 файлов) — Axios-контракт, guards, auth/cart stores,
  разворачивание ответов, маршруты, деньги.
- E2E: 4 сценария Playwright (покупка, админка, чужой заказ, конкуренция).
- Проверены: PostgreSQL, миграции, seed, dev/prod runtime `#/`, Vite proxy,
  production Docker и SPA fallback в Nginx.

### E2E

Playwright использует **отдельную** БД `online_store_e2e` и поднимает реальные backend
и Vite. Создайте БД один раз и установите браузер:

```bash
docker compose exec -T postgres psql -U store -d postgres -c 'CREATE DATABASE online_store_e2e'
pnpm exec playwright install chromium
pnpm test:e2e
```

По умолчанию тестовый администратор — `e2e-admin@example.test`; переопределяется
`E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`, БД — `E2E_DATABASE_URL`. Global setup применяет
миграции, seed и `admin:create`, но не удаляет данные рабочей БД.

### Локальная проверка секретов

В репозитории есть общий hook `.githooks/pre-push`: он запускает Gitleaks на
всей истории и блокирует push при находке. Для нового клона установите
Gitleaks и включите hook:

```bash
brew install gitleaks
# или: go install github.com/gitleaks/gitleaks/v8@v8.24.3
git config core.hooksPath .githooks
```

`.gitleaksignore` содержит точечные fingerprints для тестовых фикстур; новые
секреты не подавляются.

## Известные ограничения

- Реальный эквайринг не подключён: фиксируется заказ и статус оплаты, деньги не списываются.
- Подтверждение email и восстановление пароля не реализованы (нет почтового сервиса).
- Изображения товаров задаются URL; загрузка файлов не реализована.
- HTTPS не включён; production по умолчанию слушает HTTP на 8081.
- Seed в production автоматически не запускается; администратор — только `admin:create`.
- E2E требует отдельную БД и Chromium; `pnpm test` запускает unit/integration без браузера.
- `AGENTS.md` — локальный файл для AI-агентов, исключён из Git и не публикуется.
- `pnpm test` печатает ожидаемый stacktrace из теста обработки 500 — это проверка
  отсутствия утечки деталей.

## Troubleshooting

- **`ECONNREFUSED 5432`** — локальный PostgreSQL на 5433; проверьте `DATABASE_URL`.
- **Порт 5433 занят** — измените `POSTGRES_PORT` и `DATABASE_URL`.
- **Prisma не видит env** — конфиг грузит `../../.env`; запускайте pnpm-скрипты.
- **`prisma migrate dev` в production** — используйте `pnpm db:deploy` или сервис `migrate`.
- **Ошибка CSRF на POST** — сначала `GET /api/v1/auth/csrf`, затем `X-CSRF-Token` и cookie;
  Origin должен совпадать с `CORS_ORIGIN`.
- **`ERR_MODULE_NOT_FOUND` для `#/`** — проверьте `imports` в `apps/backend/package.json`
  и что в runtime-образ попал `package.json` с этим полем.
