import type { Router } from 'express'

import { createFileRouter } from '#/routes/file-router'

/**
 * API собирается файловым роутером: маршруты берутся из `src/api/**`
 * (в собранном виде — `dist/api/**`). Монтируется на `/api` в `app.ts`.
 */
export function createApiRouter(): Promise<Router> {
  return createFileRouter()
}
