import type { NextFunction, Request, Response } from 'express'

import { logger } from '#/lib/logger'

const SAFE_PATH = /^\/[\w\-./:]*$/

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = performance.now()

  res.on('finish', () => {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100
    const path = SAFE_PATH.test(req.path) ? req.path : '/<path>'

    logger.info('HTTP-запрос', {
      method: req.method,
      path,
      status: res.statusCode,
      durationMs,
    })
  })

  next()
}
