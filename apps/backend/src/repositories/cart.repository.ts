import { prisma } from '#/database/prisma'
import type { CartItemSource, CartProductSource } from '#/models/cart'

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

export async function findByUserId(userId: string): Promise<CartItemSource[]> {
  return prisma.cartItem.findMany({
    where: { userId },
    select: cartItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
}

export async function countByUserId(userId: string): Promise<number> {
  return prisma.cartItem.count({ where: { userId } })
}

export async function findItemById(userId: string, itemId: string): Promise<CartItemSource | null> {
  return prisma.cartItem.findFirst({
    where: { id: itemId, userId },
    select: cartItemSelect,
  })
}

export async function findItemByProduct(
  userId: string,
  productId: string,
): Promise<CartItemSource | null> {
  return prisma.cartItem.findUnique({
    where: { cart_user_product_unique: { userId, productId } },
    select: cartItemSelect,
  })
}

export async function findCartProduct(productId: string): Promise<CartProductSource | null> {
  return prisma.product.findUnique({
    where: { id: productId },
    select: cartProductSelect,
  })
}

export async function upsertItem(
  userId: string,
  productId: string,
  quantity: number,
): Promise<void> {
  await prisma.cartItem.upsert({
    where: { cart_user_product_unique: { userId, productId } },
    create: { userId, productId, quantity },
    update: { quantity },
  })
}

export async function updateItemQuantity(
  userId: string,
  itemId: string,
  quantity: number,
): Promise<number> {
  const result = await prisma.cartItem.updateMany({
    where: { id: itemId, userId },
    data: { quantity },
  })

  return result.count
}

export async function deleteItem(userId: string, itemId: string): Promise<number> {
  const result = await prisma.cartItem.deleteMany({
    where: { id: itemId, userId },
  })

  return result.count
}

export async function deleteByUserId(userId: string): Promise<number> {
  const result = await prisma.cartItem.deleteMany({ where: { userId } })

  return result.count
}
