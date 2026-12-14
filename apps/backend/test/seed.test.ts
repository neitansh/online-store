import { execFileSync } from 'node:child_process'

import { afterAll, describe, expect, it } from 'vitest'

import { prisma } from '#/database/prisma'

const DEMO_PRODUCT_ID = '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e01'

function runSeed(): void {
  execFileSync('pnpm', ['db:seed'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: process.env['TEST_DATABASE_URL'] },
    stdio: 'pipe',
  })
}

describe('seed идемпотентен и сохраняет административные изменения', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('повторный seed не перезаписывает цену и не активирует скрытый товар', async () => {
    runSeed()

    const original = await prisma.product.findUniqueOrThrow({
      where: { id: DEMO_PRODUCT_ID },
      select: { price: true, isActive: true },
    })

    try {
      await prisma.product.update({
        where: { id: DEMO_PRODUCT_ID },
        data: { price: '123456.00', isActive: false },
      })

      runSeed()

      const after = await prisma.product.findUniqueOrThrow({
        where: { id: DEMO_PRODUCT_ID },
        select: { price: true, isActive: true },
      })

      expect(after.price.toFixed(2)).toBe('123456.00')
      expect(after.isActive).toBe(false)
    } finally {
      await prisma.product.update({
        where: { id: DEMO_PRODUCT_ID },
        data: { price: original.price, isActive: original.isActive },
      })
    }
  })
})
