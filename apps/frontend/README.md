# @online-store/frontend

SPA витрины и личного кабинета магазина: Vue 3 (`<script setup lang="ts">`),
Vue Router 5 с файловой маршрутизацией, Pinia 4, Tailwind CSS 4, Vite 8 и
TypeScript 6.

## Требования

- Node.js >= 22.13 (проверено на 26.13.1).
- pnpm 12.29.0.
- Backend на `http://localhost:3001` — см. `apps/backend/README.md`.

## Команды

```bash
pnpm --filter @online-store/frontend dev        # Vite, порт 5173, /api -> localhost:3001
pnpm --filter @online-store/frontend typecheck  # vue-tsc -b
pnpm --filter @online-store/frontend build      # vue-tsc -b && vite build
pnpm --filter @online-store/frontend preview    # просмотр production-сборки
pnpm --filter @online-store/frontend test       # vitest run
```

`pnpm lint` и `pnpm format` запускаются из корня монорепозитория.

## Структура `src`

```text
src/
├── pages/                 # файловые маршруты
├── components/
│   ├── layout/            # SiteHeader, SiteFooter, AdminNavLink
│   └── ui/                # UiSelect, AnimatedNumber, PasswordInput, FieldMessage
├── router/
│   ├── index.ts           # createRouter + auto-routes
│   └── guards.ts          # auth/admin guards и безопасный redirect
├── stores/                # Pinia: auth, cart, catalog, health, admin-products
├── services/              # типизированные вызовы API
├── lib/                   # Axios-клиент, деньги, даты, ошибки, статусы
├── types/                 # DTO и типы API
├── App.vue
├── main.ts
├── style.css
└── typed-router.d.ts      # генерируется vue-router/vite
```

Псевдоним `@/` указывает на `apps/frontend/src` и настроен в
`vite.config.ts` и `tsconfig.app.json`.

## Маршруты

Маршруты генерируются из `src/pages`; массив маршрутов вручную не
поддерживается.

| Файл | URL | Доступ |
|---|---|---|
| `pages/index.vue` | `/` | публичный |
| `pages/products/index.vue` | `/products` | публичный |
| `pages/products/[id].vue` | `/products/:id` | публичный |
| `pages/cart.vue` | `/cart` | требуется вход |
| `pages/checkout.vue` | `/checkout` | требуется вход |
| `pages/account.vue` | `/account` | требуется вход |
| `pages/orders/index.vue` | `/orders` | требуется вход |
| `pages/orders/[id].vue` | `/orders/:id` | требуется вход |
| `pages/auth/login.vue` | `/auth/login` | только гость |
| `pages/auth/register.vue` | `/auth/register` | только гость |
| `pages/admin/index.vue` | `/admin` | ADMIN |
| `pages/admin/orders/index.vue` | `/admin/orders` | ADMIN |
| `pages/admin/products/index.vue` | `/admin/products` | ADMIN |
| `pages/admin/products/create.vue` | `/admin/products/create` | ADMIN |
| `pages/admin/products/[id].vue` | `/admin/products/:id` | ADMIN |
| `pages/admin/users/index.vue` | `/admin/users` | ADMIN |
| `pages/403.vue` | `/403` | публичный |
| `pages/[...path].vue` | catch-all | 404 |

`typed-router.d.ts` создаётся плагином, коммитится и не редактируется вручную.

## Guards

`src/router/guards.ts`:

- `/cart`, `/checkout`, `/orders`, `/account` и все `/admin/**` требуют сессию;
- на `/admin/**` дополнительно проверяется роль `ADMIN`, иначе `/403`;
- гость с защищённого маршрута перенаправляется на
  `/auth/login?redirect=...`;
- авторизованный пользователь с `/auth/**` перенаправляется на внутренний
  `redirect` или `/`;
- открытый redirect запрещён: принимаются только внутренние пути.

Сессия восстанавливается через `/auth/me` до первого рендера навигации.

## API-клиент

Единственный HTTP-клиент — `src/lib/api-client.ts`:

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

Клиент проверяет конверт `{ success, data, error, meta }`, извлекает
`meta.requestId` и нормализует ошибки в `ApiClientError`. Компоненты не
создают собственные Axios-инстансы; запросы находятся в
`src/services/*.service.ts`:

- `auth.service.ts`
- `cart.service.ts`
- `categories.service.ts`
- `health.service.ts`
- `orders.service.ts`
- `products.service.ts`
- `admin.service.ts`

В development Vite проксирует `/api` на `http://localhost:3001`; в
production тот же префикс передаёт Nginx. Фактический base URL клиента —
`/api/v1`. Переменная `VITE_API_BASE_URL` объявлена в `env.d.ts`, но текущий
клиент её не читает.

## Состояние

Pinia-сторы:

- `auth` — текущий пользователь, вход, регистрация, выход;
- `cart` — серверная корзина и её количество;
- `catalog` — фильтры, сортировка, пагинация и загрузка каталога;
- `health` — состояние API/БД;
- `admin-products` — состояние административного списка товаров.

Состояния загрузки используют `idle | loading | success | error`.

## Переменные окружения

Frontend читает корневой `.env` через `envDir: '../../'`. В bundle попадают
только переменные с префиксом `VITE_*`; секреты backend сюда не передаются.

Основные адреса:

- frontend — `http://localhost:5173`;
- backend API — `http://localhost:3001/api/v1`;
- Vite proxy — `/api` → `http://localhost:3001`.

## Проверки

- `pnpm --filter @online-store/frontend typecheck`
- `pnpm --filter @online-store/frontend test` — 59 тестов в 8 файлах.
- `pnpm --filter @online-store/frontend build` — production-сборка Vite.

E2E-тесты находятся в корневом `e2e/` и запускаются командой
`pnpm test:e2e`.
