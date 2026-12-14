// ---------------------------------------------------------------------------
// Контролируемое создание администратора.
//
// Запуск (из apps/backend или через pnpm --filter):
//   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='...' pnpm admin:create
//
// Пароль не принимается аргументом командной строки: аргументы видны в
// истории shell и списке процессов. Используются только переменные окружения.
// Существующего пользователя команда повышает до ADMIN, но не меняет ему
// пароль без явного ADMIN_UPDATE_PASSWORD=true.
// ---------------------------------------------------------------------------

import argon2 from 'argon2'
import { config } from 'dotenv'
import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../src/generated/prisma/client.ts'
import { passwordSchema } from '../src/models/validation/auth.ts'

config({ path: ['../../.env', '.env'], quiet: true })

const email = process.env['ADMIN_EMAIL']?.trim().toLowerCase() ?? ''
const password = process.env['ADMIN_PASSWORD'] ?? ''
const updatePassword = process.env['ADMIN_UPDATE_PASSWORD'] === 'true'

function fail(message: string): never {
  console.error(`[admin:create] ${message}`)
  process.exit(1)
}

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  fail('задайте корректный ADMIN_EMAIL')
}

const passwordResult = passwordSchema.safeParse(password)
if (!passwordResult.success) {
  fail(`ADMIN_PASSWORD: ${passwordResult.error.issues[0]?.message ?? 'некорректный пароль'}`)
}

const connectionString = process.env['DATABASE_URL']
if (!connectionString) {
  fail('DATABASE_URL не задан: проверьте .env в корне репозитория')
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })

async function main(): Promise<void> {
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  })

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  })

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          role: 'ADMIN',
          ...(updatePassword ? { passwordHash } : {}),
        },
        select: { id: true, email: true, role: true },
      })
    : await prisma.user.create({
        data: { email, passwordHash, role: 'ADMIN' },
        select: { id: true, email: true, role: true },
      })

  await prisma.auditLog.create({
    data: {
      actorId: null,
      action: existing ? 'admin.bootstrap_promoted' : 'admin.bootstrap_created',
      entity: 'user',
      entityId: user.id,
      metadata: {
        source: 'cli',
        email: user.email,
        passwordReset: existing ? updatePassword : true,
      },
    },
  })

  console.log(
    `[admin:create] ${existing ? 'пользователь повышен до ADMIN' : 'администратор создан'}: ${user.email}`,
  )
  if (existing && !updatePassword) {
    console.log('[admin:create] пароль существующего пользователя не изменён')
  }
}

main()
  .catch((error: unknown) => {
    console.error('[admin:create] ошибка:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
