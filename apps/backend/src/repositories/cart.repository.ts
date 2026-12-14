import type { Prisma } from '../generated/prisma/client.ts'
import { prisma } from '#/database/prisma'
import type { CartItemSource, CartProductSource } from '#/models/cart'

type CartDbClient = Pick<Prisma.TransactionClient, 'cartItem' | 'product'>

const cartProductSelect = {
  name: true,
  price: true,
  imageUrl: true,
  stock: true,
  isActive: true,
} as const

const cartItemSelect = {
  id: true,
  productId: true,
  quantity: true,
  product: { select: cartProductSelect },
} as const

/**
 * Блокировка строки пользователя синхронизирует все операции с его корзиной
 * и оформление заказа. Порядок блокировок единый: сначала пользователь,
 * затем товары (в оформлении заказа) — это исключает взаимные блокировки.
 */
export async function lockUserCart(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "users" WHERE id = ${userId}::uuid FOR UPDATE`
}

export async function findByUserId(
  userId: string,
  client: CartDbClient = prisma,
): Promise<CartItemSource[]> {
  return client.cartItem.findMany({
    where: { userId },
    select: cartItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
}

export async function countByUserId(userId: string, client: CartDbClient = prisma): Promise<number> {
  return client.cartItem.count({ where: { userId } })
}

export async function findItemById(
  userId: string,
  itemId: string,
  client: CartDbClient = prisma,
): Promise<CartItemSource | null> {
  return client.cartItem.findFirst({
    where: { id: itemId, userId },
    select: cartItemSelect,
  })
}

export async function findItemByProduct(
  userId: string,
  productId: string,
  client: CartDbClient = prisma,
): Promise<CartItemSource | null> {
  return client.cartItem.findUnique({
    where: { cart_user_product_unique: { userId, productId } },
    select: cartItemSelect,
  })
}

export async function findCartProduct(
  productId: string,
  client: CartDbClient = prisma,
): Promise<CartProductSource | null> {
  return client.product.findUnique({
    where: { id: productId },
    select: cartProductSelect,
  })
}

export async function upsertItem(
  userId: string,
  productId: string,
  quantity: number,
  client: CartDbClient = prisma,
): Promise<void> {
  await client.cartItem.upsert({
    where: { cart_user_product_unique: { userId, productId } },
    create: { userId, productId, quantity },
    update: { quantity },
  })
}

export async function updateItemQuantity(
  userId: string,
  itemId: string,
  quantity: number,
  client: CartDbClient = prisma,
): Promise<number> {
  const result = await client.cartItem.updateMany({
    where: { id: itemId, userId },
    data: { quantity },
  })

  return result.count
}

export async function deleteItem(
  userId: string,
  itemId: string,
  client: CartDbClient = prisma,
): Promise<number> {
  const result = await client.cartItem.deleteMany({
    where: { id: itemId, userId },
  })

  return result.count
}

export async function deleteByUserId(
  userId: string,
  client: CartDbClient = prisma,
): Promise<number> {
  const result = await client.cartItem.deleteMany({ where: { userId } })

  return result.count
}
