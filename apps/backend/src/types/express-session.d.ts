import type { UserRole } from '../generated/prisma/enums.ts'

declare module 'express-session' {
  interface SessionData {
    userId?: string
    role?: UserRole
    createdAt?: number
    lastSeenAt?: number
  }
}
