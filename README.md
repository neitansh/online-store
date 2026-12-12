# Online Store

Монорепозиторий интернет-магазина: Vue 3 + Vite на frontend, Express 5 + Prisma 7 на
backend, PostgreSQL 18, Docker Compose и Nginx. В проекте реализована файловая
маршрутизация на обеих сторонах, строгие алиасы импортов и базовая инфраструктура
безопасности. Полный бизнес-цикл магазина (корзина, заказы, админка) пока не реализован.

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
pnpm dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001/api
- PostgreSQL: `127.0.0.1:5433` (порт 5432 часто занят системным PostgreSQL)

Vite проксирует `/api` на backend, поэтому в браузере используются относительные пути.

## Структура

```text
online-store/
├── apps/
│   ├── backend/
│   │   ├── prisma/               # schema.prisma, migrations, seed.ts
│   │   ├── prisma7.config.ts     # Prisma 7 config
│   │   ├── src/
│   │   │   ├── api/              # endpoint-файлы = URL
│   │   │   ├── routes/           # file-router + монтирование
│   │   │   ├── services/         # бизнес-логика
│   │   │   ├── repositories/     # Prisma-запросы
│   │   │   ├── models/           # доменные типы и Zod-схемы
│   │   │   ├── middleware/       # auth, roles, csrf, errors
│   │   │   ├── database/         # PrismaClient + pg Pool
│   │   │   ├── config/           # валидация env
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   ├── test/                 # vitest + supertest
│   │   └── Dockerfile
│   └── frontend/
│       ├── src/
│       │   ├── pages/            # файловые страницы
│       │   ├── components/
│       │   ├── router/           # createRouter + auto-routes
│       │   ├── stores/
│       │   ├── api/
│       │   ├── types/
│       │   └── typed-router.d.ts # генерируется плагином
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

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

if (import.meta.hot) handleHotUpdate(router)
```

Ручной массив маршрутов не поддерживается. После создания файла в `src/pages`
маршрут появляется автоматически; HMR обновляет роутер без перезагрузки.

| Файл | URL |
|---|---|
| `pages/index.vue` | `/` |
| `pages/products/index.vue` | `/products` |
| `pages/products/[id].vue` | `/products/:id` |
| `pages/auth/login.vue` | `/auth/login` |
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
| `api/health.ts` | `/api/health` |
| `api/profile.ts` | `/api/profile` |
| `api/auth/login.ts` | `/api/auth/login` |
| `api/products/index.ts` | `/api/products` |
| `api/products/[id].ts` | `/api/products/:id` |
| `api/admin/users/index.ts` | `/api/admin/users` |

Правила loader:

- `index.ts` → URL родительской директории, `[id].ts` → `:id`;
- экспортируются только `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `HEAD`;
- `middleware` применяется ко всем методам файла;
- статические маршруты регистрируются раньше динамических;
- дубликаты `method + path`, конфликты `foo.ts` / `foo/index.ts` и небезопасные
  сегменты останавливают запуск с понятной ошибкой;
- файлы `_*.ts`, `*.test.ts`, `*.d.ts` и служебные модули игнорируются;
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
| `pnpm db:seed` | идемпотентный seed |

## Переменные окружения

Локально используется корневой `.env` (пример — `.env.example`). Backend и Prisma
загружают `../../.env`, затем локальный `.env`; Vite читает корень через `envDir`.
В production переменные передаются контейнерам, `.env` в образы не копируется.

| Переменная | Назначение |
|---|---|
| `DATABASE_URL` | строка подключения Prisma/pg |
| `SESSION_SECRET` | секрет сессий, минимум 32 символа |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS` | cookie и TTL сессии |
| `COOKIE_SECURE` | `true` только при HTTPS |
| `CORS_ORIGIN` | разрешённый Origin для state-changing запросов |
| `TRUST_PROXY` | доверять `X-Forwarded-*` за Nginx |
| `POSTGRES_*`, `POSTGRES_PORT` | параметры PostgreSQL |
| `VITE_API_BASE_URL` | публичный префикс API (`/api`) |

Frontend получает только `VITE_*`; секреты в bundle не попадают.

## API

Формат: успех `{ "data": ... }`, ошибка `{ "error": { "code", "message", "details?" } }`.

| Метод | Путь | Описание |
|---|---|---|
| GET | `/api/health` | реальный `SELECT 1`; 200 или 503 |
| GET | `/api/auth/csrf` | CSRF-cookie/токен |
| POST | `/api/auth/register` | регистрация, Argon2id |
| POST | `/api/auth/login` | вход, регенерация сессии |
| POST | `/api/auth/logout` | выход |
| GET | `/api/profile` | текущий пользователь (auth) |
| GET | `/api/products` | активные товары, `limit`/`offset`/`q` |
| GET | `/api/products/:id` | товар или 404 |

Безопасность: Argon2id, express-session + PostgreSQL-store (таблица `session` из
миграции), HttpOnly/SameSite=Lax cookie, CSRF double-submit (`csrf_token` +
`X-CSRF-Token`), проверка Origin, серверные роли, отсутствие `passwordHash` в ответах.

## База данных

Таблицы: `users`, `products`, `orders`, `order_items`, `cart`, `session`.

- Деньги — `NUMERIC(12,2)` / Prisma `Decimal`.
- `order_items.price` — снапшот цены на момент заказа.
- Товары удаляются мягко (`is_active`); FK из `order_items` — `RESTRICT`.
- `cart` уникален по `(user_id, product_id)`.
- CHECK-ограничения на цены, остатки и количество.
- Индексы по активности/названию товара, заказам, статусам, `session.expire`.

Миграция: `apps/backend/prisma/migrations/20261212112003_init`.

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
# заполните POSTGRES_PASSWORD и SESSION_SECRET
docker compose -f compose.prod.yaml --env-file .env.production up -d --build
docker compose -f compose.prod.yaml --env-file .env.production ps
```

Сервисы:

1. `postgres` — без публикации портов, volume, healthcheck.
2. `migrate` — one-shot `prisma migrate deploy`, `restart: "no"`.
3. `backend` — multi-stage runtime без dev-зависимостей; `package.json#exports`
   с `#/` и `dist` внутри образа; healthcheck через Node `fetch`.
4. `nginx` — собранный frontend, `/api/` → `backend:3001`, SPA `try_files`,
   gzip, security headers; наружу только `${NGINX_PORT:-8081}:80`.

Проверка:

```bash
curl -i http://localhost:8081/
curl -i http://localhost:8081/api/health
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
- 37 тестов: backend 30 (route loader, файловые API-маршруты, health 200/503,
  CSRF, error handler, отсутствие passwordHash), frontend 7 (API-клиент и
  сгенерированные маршруты).
- Проверены: PostgreSQL, миграции, seed, dev/prod runtime `#/`, Vite proxy,
  production Docker и SPA fallback в Nginx.

## Известные ограничения

- Полная бизнес-логика магазина (корзина, оформление заказа, админка) не реализована.
- HTTPS не включён; production по умолчанию слушает HTTP на 8081.
- Seed в production автоматически не запускается.
- `AGENTS.md` — локальный файл для AI-агентов, исключён из Git и не публикуется.
- `pnpm test` печатает ожидаемый stacktrace из теста обработки 500 — это проверка
  отсутствия утечки деталей.

## Troubleshooting

- **`ECONNREFUSED 5432`** — локальный PostgreSQL на 5433; проверьте `DATABASE_URL`.
- **Порт 5433 занят** — измените `POSTGRES_PORT` и `DATABASE_URL`.
- **Prisma не видит env** — конфиг грузит `../../.env`; запускайте pnpm-скрипты.
- **`prisma migrate dev` в production** — используйте `pnpm db:deploy` или сервис `migrate`.
- **Ошибка CSRF на POST** — сначала `GET /api/auth/csrf`, затем `X-CSRF-Token` и cookie;
  Origin должен совпадать с `CORS_ORIGIN`.
- **`ERR_MODULE_NOT_FOUND` для `#/`** — проверьте `imports` в `apps/backend/package.json`
  и что в runtime-образ попал `package.json` с этим полем.
