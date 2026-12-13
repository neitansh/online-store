# @online-store/backend

API интернет-магазина: Express 5, Prisma 7, PostgreSQL 18, Zod, серверные
сессии и файловая маршрутизация endpoint-файлов.

## Стек

- Node.js >= 22.13 (Docker-образ — Node 26.15.0).
- Express 5.3, TypeScript 6, Zod 4.
- Prisma ORM 7.10.1 с `@prisma/adapter-pg`.
- PostgreSQL 18.7.
- Argon2id, `express-session` + PostgreSQL-store.
- Pino + `pino-http`, Vitest + Supertest.

## Быстрый старт

Из корня монорепозитория:

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm --filter @online-store/backend dev
```

Backend слушает `http://localhost:3001`, healthcheck —
`GET http://localhost:3001/api/v1/health`.

Если нужен администратор:

```bash
ADMIN_EMAIL=admin@example.com \
ADMIN_PASSWORD='change-me-strong-password' \
pnpm admin:create
```

`admin:create` требует пароль длиной 12–128 символов, не принимает его
аргументом командной строки и не меняет пароль существующего пользователя
без `ADMIN_UPDATE_PASSWORD=true`.

## Команды

```bash
pnpm --filter @online-store/backend dev
pnpm --filter @online-store/backend build
pnpm --filter @online-store/backend start
pnpm --filter @online-store/backend typecheck
pnpm --filter @online-store/backend test
pnpm db:generate
pnpm db:migrate
pnpm db:deploy
pnpm db:seed
pnpm db:studio
pnpm admin:create
```

`db:*` и `admin:create` — корневые команды, которые проксируют вызов в
`@online-store/backend`.

## Архитектура

```text
src/
├── api/v1/          # endpoint-файлы; путь файла = URL
├── routes/          # file-router и монтирование
├── lib/             # HTTP-конверт, ошибки, логгер, контекст запроса
├── services/        # бизнес-логика и транзакции
├── repositories/    # Prisma-запросы
├── models/          # DTO и Zod-схемы
├── middleware/      # auth, roles, CSRF, rate limit, ошибки
├── database/        # PrismaClient и pg Pool
├── config/          # валидация env
├── app.ts
└── server.ts
```

Направление зависимостей: `api → services → repositories → Prisma`.
Endpoint не содержит бизнес-логики и SQL; доступ к БД — только через
репозитории.

## Файловая маршрутизация

Endpoint-файлы лежат в `src/api`.

| Файл | URL |
|---|---|
| `api/v1/health.ts` | `/api/v1/health` |
| `api/v1/auth/login.ts` | `/api/v1/auth/login` |
| `api/v1/products/index.ts` | `/api/v1/products` |
| `api/v1/products/[id].ts` | `/api/v1/products/:id` |
| `api/v1/admin/users/index.ts` | `/api/v1/admin/users` |

Правила:

- `index.ts` соответствует URL родительской директории, `[id].ts` — `:id`;
- разрешены экспорты HTTP-методов, `middleware` и `validation`;
- `middleware` применяется ко всем методам файла;
- `validation` задаёт Zod-схемы для `body`, `query`, `params` и `headers`;
- статические маршруты регистрируются раньше динамических;
- дубликаты `method + path` и конфликты `foo.ts` / `foo/index.ts` являются
  ошибкой загрузки;
- файлы `_*.ts`, `*.test.ts`, `*.spec.ts`, `*.d.ts` игнорируются;
- в dev используется `src/api`, в production — `dist/api`.

## API v1

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/v1/health` | проверка PostgreSQL |
| GET | `/api/v1/auth/csrf` | CSRF-cookie/токен |
| POST | `/api/v1/auth/register` | регистрация |
| POST | `/api/v1/auth/login` | вход |
| POST | `/api/v1/auth/logout` | выход |
| GET | `/api/v1/auth/me` | текущий пользователь |
| GET | `/api/v1/profile` | профиль |
| GET | `/api/v1/categories` | категории каталога |
| GET | `/api/v1/products` | каталог с фильтрами и пагинацией |
| GET | `/api/v1/products/:id` | карточка товара |
| GET | `/api/v1/cart` | корзина |
| POST | `/api/v1/cart/items` | добавить позицию |
| PATCH | `/api/v1/cart/items/:id` | изменить количество |
| DELETE | `/api/v1/cart/items/:id` | удалить позицию |
| DELETE | `/api/v1/cart` | очистить корзину |
| GET | `/api/v1/orders` | история заказов |
| POST | `/api/v1/orders` | создать заказ, требуется `Idempotency-Key` |
| GET | `/api/v1/orders/:id` | заказ владельца |
| POST | `/api/v1/orders/:id/cancel` | отмена заказа |
| POST | `/api/v1/admin/products` | создать товар (ADMIN) |
| PATCH/DELETE | `/api/v1/admin/products/:id` | изменить/скрыть товар (ADMIN) |
| GET | `/api/v1/admin/users` | пользователи (ADMIN) |
| PATCH | `/api/v1/admin/users/:id/role` | сменить роль (ADMIN) |
| GET | `/api/v1/admin/orders` | заказы (ADMIN) |
| GET | `/api/v1/admin/orders/:id` | заказ (ADMIN) |
| PATCH | `/api/v1/admin/orders/:id/status` | сменить статус (ADMIN) |
| GET | `/api/v1/admin/stats` | статистика (ADMIN) |

Публичные endpoint находятся под `/api/v1`; префикс `/api` добавляется при
монтировании роутера в `app.ts`.

## Контракт ответа

Успех:

```json
{
  "success": true,
  "data": {},
  "error": null,
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-13T00:00:00.000Z",
    "pagination": null
  }
}
```

Ошибка:

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные данные",
    "details": null
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-13T00:00:00.000Z",
    "pagination": null
  }
}
```

Ответы формируются через `sendSuccess`, `sendCreated`, `sendPaginated` и
`sendError` из `src/lib/http.ts`. Пагинация:
`{ page, limit, total, totalPages, hasNextPage, hasPreviousPage }`.

## База данных

Таблицы: `users`, `products`, `orders`, `order_items`, `cart`, `session`,
`rate_limits`, `idempotency_keys`, `audit_logs`.

- Деньги — `NUMERIC(12,2)` / Prisma `Decimal`.
- Товары удаляются мягко через `is_active`; FK из `order_items` — `RESTRICT`.
- `order_items.price` и `product_name_snapshot` фиксируют цену и название на
  момент заказа.
- `cart` уникален по `(user_id, product_id)`.
- `idempotency_keys` уникален по `(user_id, key)`.
- `audit_logs` хранит административные действия и изменения статусов.

Миграции:

- `20261212112003_init`
- `20261212122953_rate_limit`
- `20261212124618_user_is_blocked`
- `20261212131441_shop_business_logic`
- `20261212143000_catalog_taxonomy`
- `20261213150000_webp_product_images`

Seed идемпотентен; ADMIN создаётся только при наличии
`SEED_ADMIN_EMAIL` и `SEED_ADMIN_PASSWORD` (пароль — не короче 12 символов).
Для отдельного bootstrap используйте `pnpm admin:create`.

## Безопасность

- Argon2id для паролей; `passwordHash` не возвращается клиенту.
- `express-session` + PostgreSQL-store, HttpOnly/SameSite=Lax cookie.
- CSRF double-submit: cookie `csrf_token` + заголовок `X-CSRF-Token`.
- Проверка Origin для state-changing запросов.
- Роли `USER`/`ADMIN` проверяются на сервере.
- Владелец заказа и корзины определяется по сессии, а не по телу запроса.
- Rate limiting хранится в PostgreSQL и общий для нескольких инстансов.
- `BODY_LIMIT` ограничивает JSON-тело (default `100kb`).
- Ошибки клиенту не раскрывают stack trace, SQL и connection string.
- Request ID передаётся в `X-Request-ID` и `meta.requestId`.

## Импорты `#/`

`#/` — нативные Node.js Package Imports из `apps/backend/package.json`, а не
только tsconfig:

```json
"imports": {
  "#/*": {
    "types": "./src/*.ts",
    "development": "./src/*.ts",
    "default": "./dist/*.js"
  }
}
```

В development используется `NODE_OPTIONS=--conditions=development` и `tsx`;
в production — `dist`. Импорты пишутся без расширения:
`import { env } from '#/config/env'`.

## Переменные окружения

Backend загружает первый существующий файл: корневой `.env` или локальный
`.env` в `apps/backend`.

| Переменная | Назначение |
|---|---|
| `NODE_ENV`, `PORT`, `HOST` | режим и адрес сервера |
| `DATABASE_URL` | подключение Prisma/pg |
| `SESSION_SECRET` | секрет сессий, минимум 32 символа |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS` | cookie и TTL |
| `SESSION_IDLE_TIMEOUT_MINUTES`, `SESSION_ABSOLUTE_TIMEOUT_HOURS` | таймауты сессии |
| `COOKIE_SECURE` | `true` только при HTTPS |
| `CORS_ORIGIN` | Origin для state-changing запросов |
| `TRUST_PROXY` | доверять `X-Forwarded-*` за Nginx |
| `LOG_LEVEL` | уровень Pino |
| `BODY_LIMIT` | лимит JSON-тела (`100kb`, `1mb`) |
| `RATE_LIMIT_ENABLED` | включить rate limiter |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | общий лимит API |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX` | лимит login/register |
| `POSTGRES_APP_USER`, `POSTGRES_APP_PASSWORD` | runtime-роль в production |

В production compose требует `POSTGRES_PASSWORD` и
`POSTGRES_APP_PASSWORD`, а backend — валидный `SESSION_SECRET`; placeholder
для `SESSION_SECRET` отклоняется при старте.

## Тесты

```bash
pnpm --filter @online-store/backend test
pnpm --filter @online-store/backend typecheck
pnpm --filter @online-store/backend build
```

На текущий момент: 599 тестов в 25 файлах. Покрыты auth/CSRF, rate limit,
каталог, корзина, заказы, идемпотентность, конкурентная продажа последней
единицы, отмена, BOLA, админка, блокировка пользователя, логирование,
валидация и ошибки Prisma.

## Docker

Сборка из корня репозитория:

```bash
docker build -f apps/backend/Dockerfile --target runtime -t online-store/backend:prod .
docker build -f apps/backend/Dockerfile --target migrator -t online-store/backend:migrator .
```

`runtime` не содержит dev-зависимостей и работает под non-root пользователем.
`migrator` содержит Prisma CLI и используется one-shot сервисом `migrate` в
`compose.prod.yaml`.

## Ограничения

- Реальный эквайринг не подключён.
- Подтверждение email и восстановление пароля не реализованы.
- Изображения товаров задаются URL; загрузки файлов нет.
- HTTPS настраивается отдельно через Nginx.
