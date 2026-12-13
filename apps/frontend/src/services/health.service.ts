import { apiRequest } from '@/lib/api-client'

export type DatabaseStatus = 'up' | 'down'
export type HealthStatus = 'ok' | 'degraded'

export interface HealthDatabase {
  status: DatabaseStatus
  latencyMs: number
}

export interface HealthResponse {
  status: HealthStatus
  database: HealthDatabase
  uptime: number
  timestamp: string
  version: string
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>({ url: '/health', method: 'GET', signal })
}
