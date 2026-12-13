import { AppError } from '#/lib/app-error'
import type { CartDto, CartProductSource } from '#/models/cart'
import { toCartDto } from '#/models/cart'
import * as cartRepository from '#/repositories/cart.repository'

/** Верхняя граница количества одной позиции — общая с cartAddSchema/cartUpdateSchema. */
export const CART_MAX_QUANTITY = 99

/**
 * Верхняя граница числа разных позиций в корзине: без неё корзина
 * превращается в неограниченный список и тормозит оформление заказа.
 */
export const CART_MAX_ITEMS = 50

function assertPurchasable(
  product: CartProductSource | null,
  productId: string,
): CartProductSource {
  if (!product || !product.isActive) {
    throw new AppError(404, 'NOT_FOUND', 'Товар не найден', { productId })
  }

  return product
}

export async function getCart(userId: string): Promise<CartDto> {
  const items = await cartRepository.findByUserId(userId)

  return toCartDto(items)
}

export async function addItem(
  userId: string,
  productId: string,
  quantity: number,
): Promise<CartDto> {
  const product = assertPurchasable(await cartRepository.findCartProduct(productId), productId)

  const existing = await cartRepository.findItemByProduct(userId, productId)

  if (!existing && (await cartRepository.countByUserId(userId)) >= CART_MAX_ITEMS) {
    throw new AppError(
      409,
      'CONFLICT',
      `В корзине может быть не больше ${CART_MAX_ITEMS} позиций`,
      { maxItems: CART_MAX_ITEMS },
    )
  }

  const nextQuantity = (existing?.quantity ?? 0) + quantity

  if (nextQuantity > CART_MAX_QUANTITY) {
    throw new AppError(
      409,
      'CONFLICT',
      `В корзине может быть не больше ${CART_MAX_QUANTITY} единиц одного товара`,
      { maxQuantity: CART_MAX_QUANTITY },
    )
  }

  if (nextQuantity > product.stock) {
    throw new AppError(409, 'OUT_OF_STOCK', 'Недостаточно товара на складе', {
      productId,
      available: product.stock,
      requested: nextQuantity,
    })
  }

  await cartRepository.upsertItem(userId, productId, nextQuantity)

  return getCart(userId)
}

export async function updateItem(
  userId: string,
  itemId: string,
  quantity: number,
): Promise<CartDto> {
  const item = await cartRepository.findItemById(userId, itemId)

  if (!item) {
    throw new AppError(404, 'NOT_FOUND', 'Позиция корзины не найдена')
  }

  const product = assertPurchasable(item.product, item.productId)

  if (quantity > product.stock) {
    throw new AppError(409, 'OUT_OF_STOCK', 'Недостаточно товара на складе', {
      productId: item.productId,
      available: product.stock,
      requested: quantity,
    })
  }

  await cartRepository.updateItemQuantity(userId, itemId, quantity)

  return getCart(userId)
}

export async function removeItem(userId: string, itemId: string): Promise<CartDto> {
  const deleted = await cartRepository.deleteItem(userId, itemId)

  if (deleted === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Позиция корзины не найдена')
  }

  return getCart(userId)
}

export async function clearCart(userId: string): Promise<CartDto> {
  await cartRepository.deleteByUserId(userId)

  return getCart(userId)
}
