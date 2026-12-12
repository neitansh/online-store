import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'

import { isAppError } from '#/lib/app-error'
import { logger } from '#/lib/logger'

interface ErrorBody {
  error: {
    code: string
    message: string
    details?: unknown
  }
}

function isJsonSyntaxError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    'type' in error &&
    (error as { type?: unknown }).type === 'entity.parse.failed'
  )
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (res.headersSent) {
    next(error)
    return
  }

  if (error instanceof ZodError) {
    const body: ErrorBody = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Некорректные входные данные',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    }

    res.status(400).json(body)
    return
  }

  if (isJsonSyntaxError(error)) {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Некорректный JSON в теле запроса' },
    } satisfies ErrorBody)
    return
  }

  if (isAppError(error)) {
    const body: ErrorBody = {
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    }

    res.status(error.status).json(body)
    return
  }

  logger.error('Необработанная ошибка', {
    error: error instanceof Error ? error.message : String(error),
    ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
  })

  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' },
  } satisfies ErrorBody)
}
