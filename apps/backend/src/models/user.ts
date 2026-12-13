import type { UserRole } from '../generated/prisma/enums.ts'

export interface PublicUser {
  id: string
  email: string
  role: UserRole
  createdAt: string
  updatedAt: string
}

export interface UserSource {
  id: string
  email: string
  role: UserRole
  isBlocked: boolean
  createdAt: Date
  updatedAt: Date
}

export interface UserRecord extends UserSource {
  passwordHash: string
}

export interface AuthenticatedUser {
  id: string
  role: UserRole
}

export interface CredentialsInput {
  email: string
  password: string
}


export function toPublicUser(user: UserSource): PublicUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  }
}
