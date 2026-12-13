import type { Request, Response } from 'express'

import { env, sessionCookieName } from '#/config/env'

function promisifySessionAction(
  action: (callback: (error?: unknown) => void) => unknown,
): Promise<void> {
  return new Promise((resolve, reject) => {
    action((error?: unknown) => {
      if (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
        return
      }

      resolve()
    })
  })
}

export function regenerateSession(req: Request): Promise<void> {
  return promisifySessionAction((callback) => req.session.regenerate(callback))
}

export function saveSession(req: Request): Promise<void> {
  return promisifySessionAction((callback) => req.session.save(callback))
}

export function destroySession(req: Request): Promise<void> {
  return promisifySessionAction((callback) => req.session.destroy(callback))
}

export function clearSessionCookie(res: Response): void {
  // Атрибуты должны совпадать с выставляемой cookie: без Secure браузер
  // игнорирует удаление cookie с префиксом __Host-.
  res.clearCookie(sessionCookieName, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
  })
}
