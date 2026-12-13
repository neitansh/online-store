import { createHash } from 'node:crypto'

import { Prisma } from '../generated/prisma/client.ts'
import { prisma } from '#/database/prisma'
import { AppError } from '#/lib/errors'
import type { OrderStatus } from '../generated/prisma/enums.ts'
import { canCancel } from '#/models/order-status'
import type { OrderDto, OrderPage } from '#/models/order'
import { toOrderDto } from '#/models/order'
import * as cartRepository from '#/repositories/cart.repository'
import type { LockedProduct, NewOrderItem } from '#/repositories/order.repository'
import * as orderRepository from '#/repositories/order.repository'

export interface CreateOrderResult {
  order: OrderDto
  created: boolean
}

export interface OrderListQuery {
  limit: number
  offset: number
  status?: OrderStatus | undefined
}

/**
 * Канонический отпечаток содержимого корзины: порядок не важен,
 * поэтому позиции сортируются по productId.
 */
export function cartRequestHash(items: { productId: string; quantity: number }[]): string {
  const canonical = [...items]
    .sort((left, right) => (left.productId < right.productId ? -1 : 1))
    .map((item) => `${item.productId}:${item.quantity}`)
    .join('|')

  return createHash('sha256').update(canonical).digest('hex')
}

function idempotencyConflict(): AppError {
  return new AppError(
    409,
    'IDEMPOTENCY_CONFLICT',
    'Idempotency-Key уже использован с другим содержимым корзины',
  )
}

function isPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === code
}

/**
 * Внутренний сигнал транзакции: корзину уже забрал другой запрос.
 * Наружу не выходит — превращается в повтор заказа по Idempotency-Key
 * либо в 409 CONFLICT.
 */
class CartChangedDuringCheckoutError extends Error {
  constructor() {
    super('Cart changed during checkout')
    this.name = 'CartChangedDuringCheckoutError'
  }
}

async function replayOrder(userId: string, orderId: string): Promise<OrderDto> {
  const order = await orderRepository.findOrderDetail(userId, orderId)

  if (!order) {
    throw new AppError(404, 'NOT_FOUND', 'Заказ не найден')
  }

  return toOrderDto(order)
}

export async function createOrder(
  userId: string,
  idempotencyKey: string,
): Promise<CreateOrderResult> {
  const cartItems = await cartRepository.findByUserId(userId)
  const requestHash = cartRequestHash(cartItems)

  const existingKey = await orderRepository.findIdempotencyKey(userId, idempotencyKey)

  if (existingKey) {
    // Позиции в корзине могли измениться после первого оформления:
    // при непустой корзине отпечаток обязан совпасть, иначе это другой заказ.
    if (cartItems.length > 0 && existingKey.requestHash !== requestHash) {
      throw idempotencyConflict()
    }

    return { order: await replayOrder(userId, existingKey.orderId), created: false }
  }

  if (cartItems.length === 0) {
    throw new AppError(400, 'CART_EMPTY', 'Корзина пуста')
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const concurrentKey = await orderRepository.findIdempotencyKeyTx(tx, userId, idempotencyKey)

      if (concurrentKey) {
        if (concurrentKey.requestHash !== requestHash) {
          throw idempotencyConflict()
        }

        return { order: await replayOrder(userId, concurrentKey.orderId), created: false }
      }

      const products = await orderRepository.lockProducts(
        tx,
        cartItems.map((item) => item.productId),
      )
      const byId = new Map<string, LockedProduct>(products.map((product) => [product.id, product]))

      let totalAmount = new Prisma.Decimal(0)
      const orderItems: NewOrderItem[] = []

      for (const item of cartItems) {
        const product = byId.get(item.productId)

        if (!product || !product.isActive) {
          throw new AppError(409, 'OUT_OF_STOCK', 'Товар больше не продаётся', {
            productId: item.productId,
          })
        }

        if (product.stock < item.quantity) {
          throw new AppError(409, 'OUT_OF_STOCK', 'Недостаточно товара на складе', {
            productId: item.productId,
            available: product.stock,
            requested: item.quantity,
          })
        }

        const price = new Prisma.Decimal(product.price)

        totalAmount = totalAmount.add(price.mul(item.quantity))
        orderItems.push({
          productId: item.productId,
          productNameSnapshot: product.name,
          quantity: item.quantity,
          price,
        })
      }

      const order = await orderRepository.createOrder(tx, {
        userId,
        totalAmount,
        items: orderItems,
      })

      for (const item of orderItems) {
        const decremented = await orderRepository.decrementStock(tx, item.productId, item.quantity)

        if (decremented !== 1) {
          throw new AppError(409, 'OUT_OF_STOCK', 'Недостаточно товара на складе', {
            productId: item.productId,
            requested: item.quantity,
          })
        }
      }

      // Корзина — тоже разделяемый ресурс: два оформления с разными ключами
      // не должны списать её дважды. Удаляем позиции и сверяем число строк
      // с прочитанным составом; расхождение откатывает всю транзакцию.
      const consumed = await orderRepository.deleteCartItems(tx, userId)

      if (consumed !== cartItems.length) {
        throw new CartChangedDuringCheckoutError()
      }

      await orderRepository.createIdempotencyKey(tx, {
        userId,
        key: idempotencyKey,
        requestHash,
        orderId: order.id,
      })

      return { order: toOrderDto(order), created: true }
    })
  } catch (error) {
    // Гонка двух одинаковых запросов: второй упирается в unique(user_id, key)
    // либо в уже списанную корзину и должен получить тот же заказ,
    // а не 409 из общего обработчика.
    if (isPrismaCode(error, 'P2002') || error instanceof CartChangedDuringCheckoutError) {
      const racedKey = await orderRepository.findIdempotencyKey(userId, idempotencyKey)

      if (racedKey) {
        if (racedKey.requestHash !== requestHash) {
          throw idempotencyConflict()
        }

        return { order: await replayOrder(userId, racedKey.orderId), created: false }
      }
    }

    if (error instanceof CartChangedDuringCheckoutError) {
      throw new AppError(
        409,
        'CONFLICT',
        'Корзина изменилась во время оформления заказа, повторите попытку',
      )
    }

    throw error
  }
}

export async function listOrders(userId: string, query: OrderListQuery): Promise<OrderPage> {
  const { items, total } = await orderRepository.findOrderPage(userId, query)

  return {
    items: items.map((item) => ({
      id: item.id,
      status: item.status,
      totalAmount: item.totalAmount.toFixed(2),
      createdAt: item.createdAt.toISOString(),
      itemCount: item.itemCount,
    })),
    total,
    limit: query.limit,
    offset: query.offset,
  }
}

export async function getOrder(userId: string, orderId: string): Promise<OrderDto> {
  return replayOrder(userId, orderId)
}

export async function cancelOrder(userId: string, orderId: string): Promise<OrderDto> {
  return prisma.$transaction(async (tx) => {
    const cancelled = await orderRepository.applyCancellation(tx, userId, orderId)

    if (cancelled === 0) {
      const current = await orderRepository.findOrderDetailTx(tx, userId, orderId)

      if (!current) {
        throw new AppError(404, 'NOT_FOUND', 'Заказ не найден')
      }

      // Повторная отмена идемпотентна и не восстанавливает остатки второй раз.
      if (current.status === 'CANCELLED') {
        return toOrderDto(current)
      }

      throw new AppError(
        409,
        'INVALID_ORDER_STATUS',
        canCancel(current.status)
          ? 'Не удалось отменить заказ, повторите попытку'
          : 'Заказ нельзя отменить в текущем статусе',
        { status: current.status },
      )
    }

    const items = await orderRepository.findOrderItems(tx, orderId)

    for (const item of items) {
      await orderRepository.incrementStock(tx, item.productId, item.quantity)
    }

    await orderRepository.createAuditLog(tx, {
      actorId: userId,
      action: 'order.cancelled',
      entity: 'order',
      entityId: orderId,
      metadata: {
        status: 'CANCELLED',
        itemCount: items.length,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      },
    })

    const order = await orderRepository.findOrderDetailTx(tx, userId, orderId)

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Заказ не найден')
    }

    return toOrderDto(order)
  })
}
