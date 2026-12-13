import type { Prisma } from '../generated/prisma/client.ts'
import type { OrderStatus } from '../generated/prisma/enums.ts'
import type { OrderSelect } from '../generated/prisma/models.ts'
import { prisma } from '#/database/prisma'
import type { OrderItemSource, OrderSource, OrderSummarySource } from '#/models/order'

export type OrderTx = Prisma.TransactionClient

export interface LockedProduct {
  id: string
  name: string
  price: string
  stock: number
  isActive: boolean
}

export interface NewOrderItem {
  productId: string
  productNameSnapshot: string
  quantity: number
  price: Prisma.Decimal
}

export interface NewOrder {
  userId: string
  totalAmount: Prisma.Decimal
  items: NewOrderItem[]
}

export interface IdempotencyRecord {
  requestHash: string
  orderId: string
}

export interface OrderPageQuery {
  limit: number
  offset: number
  status?: OrderStatus | undefined
}

export interface OrderPageResult {
  items: OrderSummarySource[]
  total: number
}

const orderItemSelect = {
  id: true,
  productId: true,
  productNameSnapshot: true,
  quantity: true,
  price: true,
} as const

const orderDetailSelect = {
  id: true,
  status: true,
  totalAmount: true,
  createdAt: true,
  items: {
    select: orderItemSelect,
    orderBy: [{ productNameSnapshot: 'asc' }, { id: 'asc' }],
  },
} satisfies OrderSelect

const orderSummarySelect = {
  id: true,
  status: true,
  totalAmount: true,
  createdAt: true,
  _count: { select: { items: true } },
} satisfies OrderSelect

type OrderSummaryRow = {
  id: string
  status: OrderStatus
  totalAmount: Prisma.Decimal
  createdAt: Date
  _count: { items: number }
}

function toSummary(source: OrderSummaryRow): OrderSummarySource {
  return {
    id: source.id,
    status: source.status,
    totalAmount: source.totalAmount,
    createdAt: source.createdAt,
    itemCount: source._count.items,
  }
}

export async function findOrderDetail(
  userId: string,
  orderId: string,
): Promise<OrderSource | null> {
  return prisma.order.findFirst({
    where: { id: orderId, userId },
    select: orderDetailSelect,
  })
}

export async function findOrderDetailTx(
  tx: OrderTx,
  userId: string,
  orderId: string,
): Promise<OrderSource | null> {
  return tx.order.findFirst({
    where: { id: orderId, userId },
    select: orderDetailSelect,
  })
}

export async function findOrderPage(
  userId: string,
  query: OrderPageQuery,
): Promise<OrderPageResult> {
  const where = {
    userId,
    ...(query.status ? { status: query.status } : {}),
  }

  const [rows, total] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      select: orderSummarySelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.order.count({ where }),
  ])

  return { items: rows.map((row) => toSummary(row)), total }
}

export async function findIdempotencyKey(
  userId: string,
  key: string,
): Promise<IdempotencyRecord | null> {
  return prisma.idempotencyKey.findUnique({
    where: { idempotency_user_key_unique: { userId, key } },
    select: { requestHash: true, orderId: true },
  })
}

export async function findIdempotencyKeyTx(
  tx: OrderTx,
  userId: string,
  key: string,
): Promise<IdempotencyRecord | null> {
  return tx.idempotencyKey.findUnique({
    where: { idempotency_user_key_unique: { userId, key } },
    select: { requestHash: true, orderId: true },
  })
}

/**
 * Блокирует строки товаров в транзакции. Порядок — по id, чтобы два
 * параллельных оформления не взяли блокировки в разном порядке (дедлок).
 * Цена приводится к тексту: NUMERIC не проходит через JSON-сериализацию
 * raw-запроса иначе, чем строкой.
 */
export async function lockProducts(tx: OrderTx, productIds: string[]): Promise<LockedProduct[]> {
  if (productIds.length === 0) {
    return []
  }

  // Один запрос вместо N: PostgreSQL сортирует строки до FOR UPDATE,
  // поэтому порядок блокировок остаётся стабильным и дедлоки не появляются.
  return tx.$queryRaw<LockedProduct[]>`
    SELECT id, name, price::text AS price, stock, is_active AS "isActive"
    FROM products
    WHERE id = ANY(${productIds}::uuid[])
    ORDER BY id
    FOR UPDATE
  `
}

export async function createOrder(tx: OrderTx, order: NewOrder): Promise<OrderSource> {
  return tx.order.create({
    data: {
      userId: order.userId,
      totalAmount: order.totalAmount,
      items: {
        create: order.items.map((item) => ({
          productId: item.productId,
          productNameSnapshot: item.productNameSnapshot,
          quantity: item.quantity,
          price: item.price,
        })),
      },
    },
    select: orderDetailSelect,
  })
}

/**
 * Условное списание остатка: UPDATE выполняется, только если остатка хватает.
 * Это вторая (после `SELECT … FOR UPDATE` и проверки в сервисе) гарантия того,
 * что остаток не уйдёт в минус даже при аномалии уровня изоляции.
 * Возвращает число изменённых строк: 0 — списание не выполнено.
 */
export async function decrementStock(
  tx: OrderTx,
  productId: string,
  quantity: number,
): Promise<number> {
  const result = await tx.product.updateMany({
    where: { id: productId, stock: { gte: quantity } },
    data: { stock: { decrement: quantity } },
  })

  return result.count
}

export async function incrementStock(
  tx: OrderTx,
  productId: string,
  quantity: number,
): Promise<void> {
  await tx.product.update({
    where: { id: productId },
    data: { stock: { increment: quantity } },
    select: { id: true },
  })
}

export async function deleteCartItems(tx: OrderTx, userId: string): Promise<number> {
  const result = await tx.cartItem.deleteMany({ where: { userId } })

  return result.count
}

export async function createIdempotencyKey(
  tx: OrderTx,
  input: { userId: string; key: string; requestHash: string; orderId: string },
): Promise<void> {
  await tx.idempotencyKey.create({
    data: {
      userId: input.userId,
      key: input.key,
      requestHash: input.requestHash,
      orderId: input.orderId,
    },
    select: { id: true },
  })
}

export async function findOrderItems(tx: OrderTx, orderId: string): Promise<OrderItemSource[]> {
  return tx.orderItem.findMany({
    where: { orderId },
    select: orderItemSelect,
    orderBy: [{ productNameSnapshot: 'asc' }, { id: 'asc' }],
  })
}

/**
 * Атомарная отмена: условие по статусу гарантирует, что восстановление
 * остатков выполнит ровно одна транзакция, даже при повторных запросах.
 */
export async function applyCancellation(
  tx: OrderTx,
  userId: string,
  orderId: string,
): Promise<number> {
  const result = await tx.order.updateMany({
    where: {
      id: orderId,
      userId,
      status: { in: ['PENDING', 'PAID'] },
    },
    data: { status: 'CANCELLED' },
  })

  return result.count
}

export async function createAuditLog(
  tx: OrderTx,
  input: {
    actorId: string
    action: string
    entity: string
    entityId: string
    metadata: Prisma.InputJsonValue
  },
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      metadata: input.metadata,
    },
    select: { id: true },
  })
}
