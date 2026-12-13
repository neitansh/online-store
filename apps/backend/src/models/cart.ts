import type { Prisma } from '../generated/prisma/client.ts'

export type MoneyValue = Prisma.Decimal

export interface CartProductSource {
  name: string
  price: MoneyValue
  imageUrl: string | null
  stock: number
  isActive: boolean
}

export interface CartItemSource {
  id: string
  productId: string
  quantity: number
  product: CartProductSource
}

export interface CartItemDto {
  id: string
  productId: string
  name: string
  imageUrl: string | null
  price: string
  quantity: number
  stock: number
  lineTotal: string
}

export interface CartDto {
  items: CartItemDto[]
  totalQuantity: number
  totalAmount: string
}

export function toCartItemDto(item: CartItemSource): CartItemDto {
  return {
    id: item.id,
    productId: item.productId,
    name: item.product.name,
    imageUrl: item.product.imageUrl,
    price: item.product.price.toFixed(2),
    quantity: item.quantity,
    stock: item.product.stock,
    lineTotal: item.product.price.mul(item.quantity).toFixed(2),
  }
}

/**
 * Сумма считается в Decimal, а не в float: цены — NUMERIC(12,2),
 * поэтому итог обязан совпадать с суммой позиций до копейки.
 */
export function toCartDto(items: CartItemSource[]): CartDto {
  const [firstItem, ...rest] = items

  if (!firstItem) {
    return { items: [], totalQuantity: 0, totalAmount: '0.00' }
  }

  const totalAmount = rest.reduce(
    (sum, item) => sum.add(item.product.price.mul(item.quantity)),
    firstItem.product.price.mul(firstItem.quantity),
  )

  return {
    items: items.map(toCartItemDto),
    totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
    totalAmount: totalAmount.toFixed(2),
  }
}
