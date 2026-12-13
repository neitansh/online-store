import { apiRequest } from '@/lib/api-client'
import type { UserDto, UserResponse } from '@/types/api'

export interface Credentials {
  email: string
  password: string
}

export interface CsrfResponse {
  csrfToken: string
}

export interface LogoutResponse {
  success: boolean
}

export function fetchCsrfToken(signal?: AbortSignal): Promise<CsrfResponse> {
  return apiRequest<CsrfResponse>({ url: '/auth/csrf', method: 'GET', signal })
}

export function register(credentials: Credentials, signal?: AbortSignal): Promise<UserResponse> {
  return apiRequest<UserResponse>({
    url: '/auth/register',
    method: 'POST',
    data: credentials,
    signal,
  })
}

export function login(credentials: Credentials, signal?: AbortSignal): Promise<UserResponse> {
  return apiRequest<UserResponse>({ url: '/auth/login', method: 'POST', data: credentials, signal })
}

export function logout(signal?: AbortSignal): Promise<LogoutResponse> {
  return apiRequest<LogoutResponse>({ url: '/auth/logout', method: 'POST', signal })
}

export function fetchMe(signal?: AbortSignal): Promise<UserResponse> {
  return apiRequest<UserResponse>({ url: '/auth/me', method: 'GET', signal })
}

export type { UserDto }
