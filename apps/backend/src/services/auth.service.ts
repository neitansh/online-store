import argon2 from 'argon2'
import { Prisma } from '../generated/prisma/client.ts'

import { AppError } from '#/lib/app-error'
import { logger } from '#/lib/logger'
import { clearFailedLogins, penalizeFailedLogin } from '#/lib/login-throttle'
import type { CredentialsInput, PublicUser, UserRecord } from '#/models/user'
import { toPublicUser } from '#/models/user'
import {
  createUser,
  existsByEmail,
  findByEmail,
  updatePasswordHash,
} from '#/repositories/user.repository'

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
  } catch (error) {
    // Только unique-конфликт email превращаем в 409; сбой БД не должен
    // выглядеть как «email занят».
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'CONFLICT', 'Пользователь с таким email уже зарегистрирован')
    }

    throw error
  }
}

let dummyHashPromise: Promise<string> | null = null

function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword('dummy-password-for-timing-equalization')
  return dummyHashPromise
}

export async function authenticate(input: CredentialsInput): Promise<PublicUser> {
  const user: UserRecord | null = await findByEmail(input.email)

  if (!user) {
    // Выравниваем время ответа с проверкой существующего пользователя.
    await verifyPassword(await getDummyHash(), input.password)
    // Тот же учёт неудач и та же пауза, что и для неверного пароля: иначе
    // задержка выдавала бы существование аккаунта.
    await penalizeFailedLogin(input.email)
    throw new AppError(401, 'UNAUTHENTICATED', 'Неверный email или пароль')
  }

  const valid = await verifyPassword(user.passwordHash, input.password)

  // Одинаковый ответ для неверного пароля и заблокированного аккаунта:
  // клиент не должен узнавать статус чужого аккаунта.
  if (!valid || user.isBlocked) {
    await penalizeFailedLogin(input.email)
    throw new AppError(401, 'UNAUTHENTICATED', 'Неверный email или пароль')
  }

  await clearFailedLogins(input.email)
  await rehashIfOutdated(user, input.password)

  return toPublicUser(user)
}

/**
 * Успешный вход — единственный момент, когда открытый пароль доступен,
 * поэтому параметры Argon2 обновляются здесь. Ошибку сохранения не
 * превращаем в отказ: вход уже подтверждён, а старый хеш остаётся рабочим.
 */
async function rehashIfOutdated(user: UserRecord, password: string): Promise<void> {
  if (!argon2.needsRehash(user.passwordHash, ARGON2_OPTIONS)) {
    return
  }

  try {
    await updatePasswordHash(user.id, await hashPassword(password))
  } catch (error) {
    logger.warn({ err: error, userId: user.id }, 'Не удалось обновить параметры хеша пароля')
  }
}
