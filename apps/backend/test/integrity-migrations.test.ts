import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import pg from 'pg'
import { afterAll, describe, expect, it } from 'vitest'

import { prisma } from '#/database/prisma'

const { Client } = pg
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'prisma/migrations')
const TEMP_DB = 'online_store_migration_test'

afterAll(async () => {
  await prisma.$disconnect()
})

function databaseUrlFor(name: string): string {
  const url = new URL(process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'] ?? '')
  url.pathname = `/${name}`
  return url.toString()
}

async function migrationSqlFiles(): Promise<Array<{ name: string; sql: string }>> {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true })
  const dirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  const files = await Promise.all(
    dirs.map(async (name) => ({
      name,
      sql: await readFile(path.join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8'),
    })),
  )
  return files
}

describe('ограничения целостности PostgreSQL', () => {
  it('отклоняет недопустимую категорию товара на уровне БД', async () => {
    const id = randomUUID()
    await expect(
      prisma.$executeRaw`
        INSERT INTO "products" ("id", "name", "price", "stock", "updated_at", "category")
        VALUES (${id}::uuid, 'bad-category', 1.00, 0, now(), 'INVALID')
      `,
    ).rejects.toThrow()
  })

  it('отклоняет количество в корзине больше 99 на уровне БД', async () => {
    const user = await prisma.user.create({
      data: { email: `constraint-${randomUUID()}@example.test`, passwordHash: 'test-hash' },
      select: { id: true },
    })
    const product = await prisma.product.create({
      data: { name: 'Constraint product', price: '1.00', stock: 1000 },
      select: { id: true },
    })

    try {
      await expect(
        prisma.$executeRaw`
          INSERT INTO "cart" ("id", "user_id", "product_id", "quantity", "updated_at")
          VALUES (${randomUUID()}::uuid, ${user.id}::uuid, ${product.id}::uuid, 100, now())
        `,
      ).rejects.toThrow()
    } finally {
      await prisma.cartItem.deleteMany({ where: { userId: user.id } })
      await prisma.product.delete({ where: { id: product.id } })
      await prisma.user.delete({ where: { id: user.id } })
    }
  })
})

describe('миграции: пустая БД и исторические order_items', () => {
  it('проходят на пустой БД и безопасно заполняют snapshot в существующих заказах', async () => {
    const migrations = await migrationSqlFiles()
    const snapshotIndex = migrations.findIndex((m) => m.name.includes('shop_business_logic'))
    expect(snapshotIndex).toBeGreaterThan(0)

    const admin = new Client({ connectionString: databaseUrlFor('postgres') })
    await admin.connect()

    try {
      await admin.query(`DROP DATABASE IF EXISTS "${TEMP_DB}" WITH (FORCE)`)
      await admin.query(`CREATE DATABASE "${TEMP_DB}"`)

      const client = new Client({ connectionString: databaseUrlFor(TEMP_DB) })
      await client.connect()

      try {
        for (const migration of migrations.slice(0, snapshotIndex)) {
          await client.query(migration.sql)
        }

        const userId = randomUUID()
        const productId = randomUUID()
        const orderId = randomUUID()
        const itemId = randomUUID()
        await client.query(
          `INSERT INTO "users" ("id", "email", "password_hash", "updated_at")
           VALUES ($1::uuid, 'migration@example.test', 'hash', now())`,
          [userId],
        )
        await client.query(
          `INSERT INTO "products" ("id", "name", "price", "stock", "updated_at")
           VALUES ($1::uuid, 'Исторический товар', 10.00, 1, now())`,
          [productId],
        )
        await client.query(
          `INSERT INTO "orders" ("id", "user_id", "total_amount", "updated_at")
           VALUES ($1::uuid, $2::uuid, 10.00, now())`,
          [orderId, userId],
        )
        await client.query(
          `INSERT INTO "order_items" ("id", "order_id", "product_id", "quantity", "price")
           VALUES ($1::uuid, $2::uuid, $3::uuid, 1, 10.00)`,
          [itemId, orderId, productId],
        )

        for (const migration of migrations.slice(snapshotIndex)) {
          await client.query(migration.sql)
        }

        const result = await client.query<{ product_name_snapshot: string }>(
          `SELECT "product_name_snapshot" FROM "order_items" WHERE "id" = $1::uuid`,
          [itemId],
        )
        expect(result.rows[0]?.product_name_snapshot).toBe('Исторический товар')

        const constraints = await client.query<{ count: string }>(
          `SELECT count(*) FROM pg_constraint
           WHERE conname IN ('cart_quantity_max_check', 'products_category_check')`,
        )
        expect(Number(constraints.rows[0]?.count)).toBe(2)
      } finally {
        await client.end()
      }
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS "${TEMP_DB}" WITH (FORCE)`)
      await admin.end()
    }
  })
})
