# @online-store/frontend

SPA витрины магазина: Vue 3 (`<script setup lang="ts">`), Vue Router 5, Pinia 4, Tailwind CSS 4, Vite 8.

## Команды

```bash
pnpm --filter @online-store/frontend dev        # порт 5173, прокси /api -> http://localhost:3001
pnpm --filter @online-store/frontend typecheck  # vue-tsc -b
pnpm --filter @online-store/frontend build      # vue-tsc -b && vite build
pnpm --filter @online-store/frontend test       # vitest run
```

## Устройство `src`

- `api/client.ts` — типизированный `request<T>()`: конверт `{ data }` / `{ error }`, класс `ApiError`, base URL из `VITE_API_BASE_URL` (по умолчанию `/api`).
- `api/health.ts`, `api/products.ts` — типы и методы API.
- `stores/health.ts`, `stores/catalog.ts` — Pinia-сторы с состояниями `idle | loading | success | error`.
- `router/index.ts` — `/` и catch-all 404.
- `views/` — `HomeView` (статус API/БД + каталог), `NotFoundView`.

Переменные окружения читаются из корневого `.env` (`envDir: '../../'`), наружу отдаются только `VITE_*`.
