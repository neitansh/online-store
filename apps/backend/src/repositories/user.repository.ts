import { prisma } from '#/database/prisma'
import type { UserRole } from '../generated/prisma/enums.ts'
import type { PublicUser, UserRecord } from '#/models/user'
import { toPublicUser } from '#/models/user'

const publicUserSelect = {
  id: true,
  email: true,
  role: true,
  isBlocked: true,
  createdAt: true,
  updatedAt: true,
} as const

export async function findByEmail(email: string): Promise<UserRecord | null> {
  return prisma.user.findUnique({
    where: { email },
    select: { ...publicUserSelect, passwordHash: true },
  })
}

export async function findById(id: string): Promise<PublicUser | null> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: publicUserSelect,
  })

  return user ? toPublicUser(user) : null
}

export async function createUser(email: string, passwordHash: string): Promise<PublicUser> {
  const user = await prisma.user.create({
    data: { email, passwordHash },
    select: publicUserSelect,
  })

  return toPublicUser(user)
}

export async function updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  })
}

export async function existsByEmail(email: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  })

  return user !== null
}

export interface SessionUser {
  id: string
  role: UserRole
  isBlocked: boolean
}

export async function findSessionUser(id: string): Promise<SessionUser | null> {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, isBlocked: true },
  })
}
