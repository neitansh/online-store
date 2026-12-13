import type { ClientErrorCode, ErrorCode } from '@/types/api'

export type ApiClientErrorCode = ErrorCode | ClientErrorCode

export interface ApiClientErrorOptions {
  status: number | null
  code: ApiClientErrorCode
  message: string
  requestId: string | null
  details: unknown
  cause?: unknown
  isCanceled?: boolean
  isNetworkError?: boolean
}

export class ApiClientError extends Error {
  readonly status: number | null
  readonly code: ApiClientErrorCode
  readonly requestId: string | null
  readonly details: unknown
  readonly isCanceled: boolean
  readonly isNetworkError: boolean

  constructor(options: ApiClientErrorOptions) {
    super(options.message)
    this.name = 'ApiClientError'
    this.status = options.status
    this.code = options.code
    this.requestId = options.requestId
    this.details = options.details
    this.isCanceled = options.isCanceled ?? false
    this.isNetworkError = options.isNetworkError ?? false

    if (options.cause !== undefined) {
      this.cause = options.cause
    }
  }
}
