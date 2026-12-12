import { prisma } from '#/database/prisma'
import type { PublicUser, UserRecord } from '#/models/user'
import { toPublicUser } from '#/models/user'

const publicUserSelect = {
  id: true,
  email: true,
  role: true,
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

export async function existsByEmail(email: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  })

  return user !== null
}
