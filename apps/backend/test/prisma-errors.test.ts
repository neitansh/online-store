import { randomUUID } from 'node:crypto'

import { PrismaPg } from '@prisma/adapter-pg'
import { afterAll, describe, expect, it } from 'vitest'

import { prisma } from '#/database/prisma'
import { PrismaClient } from '#/generated/prisma/client'
import { normalizeError } from '#/lib/errors'

const createdUserIds: string[] = []

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
  }
})

describe('нормализация реальных ошибок Prisma', () => {
  it('уникальное ограничение → 409 CONFLICT', async () => {
    const email = `prisma-${randomUUID()}@example.com`
    const user = await prisma.user.create({ data: { email, passwordHash: 'hash' } })
    createdUserIds.push(user.id)

    let error: unknown

    try {
      await prisma.user.create({ data: { email, passwordHash: 'hash' } })
    } catch (caught) {
      error = caught
    }

    const normalized = normalizeError(error)
    expect(normalized.status).toBe(409)
    expect(normalized.code).toBe('CONFLICT')
    expect(normalized.details).toBeNull()
  })

  it('нарушение внешнего ключа → 409 CONFLICT', async () => {
    let error: unknown

    try {
      await prisma.cartItem.create({
        data: { userId: randomUUID(), productId: randomUUID(), quantity: 1 },
      })
    } catch (caught) {
      error = caught
    }

    const normalized = normalizeError(error)
    expect(normalized.status).toBe(409)
    expect(normalized.code).toBe('CONFLICT')
  })

  it('P2025 (запись не найдена) → 404 NOT_FOUND', async () => {
    let error: unknown

    try {
      await prisma.user.delete({ where: { id: randomUUID() } })
    } catch (caught) {
      error = caught
    }

    const normalized = normalizeError(error)
    expect(normalized.status).toBe(404)
    expect(normalized.code).toBe('NOT_FOUND')
  })

  it('недоступная PostgreSQL → 503 SERVICE_UNAVAILABLE', async () => {
    const client = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: 'postgresql://store:wrong@127.0.0.1:1/online_store?connect_timeout=1',
      }),
    })

    let error: unknown

    try {
      await client.$queryRaw`SELECT 1`
    } catch (caught) {
      error = caught
    } finally {
      await client.$disconnect()
    }

    const normalized = normalizeError(error)
    expect(normalized.status).toBe(503)
    expect(normalized.code).toBe('SERVICE_UNAVAILABLE')
  })

  it('ошибка конфигурации Prisma не раскрывает детали и даёт 500', () => {
    const normalized = normalizeError({ code: 'P2021', message: 'table does not exist' })

    expect(normalized.status).toBe(500)
    expect(normalized.code).toBe('INTERNAL_SERVER_ERROR')
    expect(normalized.details).toBeNull()
    expect(JSON.stringify(normalized)).not.toContain('table does not exist')
  })
})
