import { randomUUID } from 'node:crypto'

import type { Response } from 'express'

import type { AppError } from '#/lib/errors'
import { getRequestId } from '#/lib/request-context'

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface ApiMeta {
  requestId: string
  timestamp: string
  pagination: Pagination | null
}

export interface ApiSuccess<T> {
  success: true
  data: T
  error: null
  meta: ApiMeta
}

export interface ApiFailure {
  success: false
  data: null
  error: {
    code: string
    message: string
    details: unknown
  }
  meta: ApiMeta
}

export interface SuccessOptions {
  status?: number
  pagination?: Pagination | null
}

export function buildPagination(page: number, limit: number, total: number): Pagination {
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0

  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  }
}

function resolveRequestId(res: Response): string {
  const fromLocals = res.locals['requestId']

  if (typeof fromLocals === 'string' && fromLocals.length > 0) {
    return fromLocals
  }

  const fromContext = getRequestId()
  const requestId = fromContext ?? randomUUID()

  res.locals['requestId'] = requestId
  res.setHeader('X-Request-ID', requestId)
  return requestId
}

function meta(res: Response, pagination: Pagination | null): ApiMeta {
  return {
    requestId: resolveRequestId(res),
    timestamp: new Date().toISOString(),
    pagination,
  }
}

export function sendSuccess<T>(res: Response, data: T, options: SuccessOptions = {}): void {
  const body: ApiSuccess<T> = {
    success: true,
    data,
    error: null,
    meta: meta(res, options.pagination ?? null),
  }

  res.status(options.status ?? 200).json(body)
}

export function sendCreated<T>(res: Response, data: T): void {
  sendSuccess(res, data, { status: 201 })
}

export function sendPaginated<T>(res: Response, data: T, pagination: Pagination): void {
  sendSuccess(res, data, { pagination })
}

export function sendError(res: Response, error: AppError): void {
  const requestId = resolveRequestId(res)

  const body: ApiFailure = {
    success: false,
    data: null,
    error: {
      code: error.code,
      message: error.message,
      details: error.details ?? null,
    },
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
      pagination: null,
    },
  }

  res.setHeader('X-Request-ID', requestId)
  res.status(error.status).json(body)
}
