import { AsyncLocalStorage } from 'node:async_hooks'

import type { Logger } from 'pino'

export interface RequestContext {
  requestId: string
  logger: Logger
}

export const requestContext = new AsyncLocalStorage<RequestContext>()

export function getRequestContext(): RequestContext | undefined {
  return requestContext.getStore()
}

export function getRequestId(): string | undefined {
  return requestContext.getStore()?.requestId
}

export function getRequestLogger(): Logger | undefined {
  return requestContext.getStore()?.logger
}
