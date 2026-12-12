import argon2 from 'argon2'

import { AppError } from '#/lib/app-error'
import type { CredentialsInput, PublicUser, UserRecord } from '#/models/user'
import { toPublicUser } from '#/models/user'
import { createUser, existsByEmail, findByEmail } from '#/repositories/user.repository'

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS)
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password)
  } catch {
    return false
  }
}

export async function register(input: CredentialsInput): Promise<PublicUser> {
  if (await existsByEmail(input.email)) {
    throw new AppError(409, 'CONFLICT', 'Пользователь с таким email уже зарегистрирован')
  }

  const passwordHash = await hashPassword(input.password)

  try {
    return await createUser(input.email, passwordHash)
  } catch {
    throw new AppError(409, 'CONFLICT', 'Пользователь с таким email уже зарегистрирован')
  }
}

export async function authenticate(input: CredentialsInput): Promise<PublicUser> {
  const user: UserRecord | null = await findByEmail(input.email)

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Неверный email или пароль')
  }

  const valid = await verifyPassword(user.passwordHash, input.password)

  if (!valid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Неверный email или пароль')
  }

  return toPublicUser(user)
}
