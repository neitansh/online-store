import { Prisma } from '../generated/prisma/client.ts'
import type { OrderStatus } from '../generated/prisma/enums.ts'
import { prisma } from '#/database/prisma'
import { AppError } from '#/lib/errors'
import type {
  AdminOrderDetailDto,
  AdminOrderSummaryDto,
  AdminStatsDto,
  AdminUserDto,
} from '#/models/admin'
import { canTransition } from '#/models/order-status'
import type { ProductDto } from '#/models/product'
import { toProductDto } from '#/models/product'
import {
  countAdmins,
  createAuditLog,
  findAdminUser,
  getAdminOrder,
  getAdminStats,
  listAdminOrders,
  listUsers,
  setUserRole,
} from '#/repositories/admin.repository'
import {
  createProduct,
  findAdminPage,
  findAdminProductById,
  softDeleteProduct,
  updateProduct,
} from '#/repositories/product.repository'
import { deleteSessionsForUser } from '#/repositories/session.repository'

function toAdminUser(user: {
  id: string
  email: string
  role: 'USER' | 'ADMIN'
  isBlocked: boolean
  createdAt: Date
  updatedAt: Date
}): AdminUserDto {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    isBlocked: user.isBlocked,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  }
}

export async function getUsers(query: { limit: number; offset: number; q?: string | undefined }) {
  const page = await listUsers(query)
  return {
    items: page.items.map(toAdminUser),
    total: page.total,
    limit: query.limit,
    offset: query.offset,
  }
}

export async function changeUserRole(
  actorId: string,
  targetId: string,
  role: 'USER' | 'ADMIN',
): Promise<AdminUserDto> {
  const target = await findAdminUser(targetId)

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Пользователь не найден')
  }

  if (actorId === targetId) {
    throw new AppError(409, 'CONFLICT', 'Нельзя изменить собственную роль')
  }

  if (target.role === 'ADMIN' && role === 'USER') {
    const admins = await countAdmins()

    if (admins <= 1) {
      throw new AppError(409, 'CONFLICT', 'Нельзя лишить систему последнего администратора')
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await setUserRole(targetId, role, tx)

    // Смена роли обязана аннулировать уже выданные сессии цели: иначе старая
    // cookie продолжает нести прежние права и изменение роли не вступает в силу.
    await deleteSessionsForUser(tx, targetId)

    await createAuditLog(
      {
        actorId,
        action: 'user.role_changed',
        entity: 'user',
        entityId: targetId,
        metadata: { from: target.role, to: role },
      },
      tx,
    )

    return user
  })

  return toAdminUser(updated)
}

export async function getProductsForAdmin(id: string): Promise<ProductDto> {
  const product = await findAdminProductById(id)

  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Товар не найден')
  }

  return toProductDto(product)
}

export async function getAdminProducts(query: {
  limit: number
  offset: number
  status: 'all' | 'active' | 'inactive'
  q?: string | undefined
  category?: string | undefined
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name' | undefined
}) {
  const page = await findAdminPage(query)

  return {
    items: page.items.map(toProductDto),
    total: page.total,
    limit: query.limit,
    offset: query.offset,
  }
}

export async function createAdminProduct(input: {
  name: string
  description?: string | null | undefined
  price: string
  imageUrl?: string | null | undefined
  stock: number
  isActive: boolean
  category?: string | undefined
  brand?: string | null | undefined
  tagline?: string | null | undefined
  isFeatured?: boolean | undefined
}): Promise<ProductDto> {
  const product = await createProduct({
    name: input.name,
    description: input.description ?? null,
    price: input.price,
    imageUrl: input.imageUrl ?? null,
    stock: input.stock,
    isActive: input.isActive,
    category: input.category ?? 'OTHER',
    brand: input.brand ?? null,
    tagline: input.tagline ?? null,
    isFeatured: input.isFeatured ?? false,
  })

  return toProductDto(product)
}

export async function updateAdminProduct(
  id: string,
  input: {
    name?: string | undefined
    description?: string | null | undefined
    price?: string | undefined
    imageUrl?: string | null | undefined
    stock?: number | undefined
    isActive?: boolean | undefined
    category?: string | undefined
    brand?: string | null | undefined
    tagline?: string | null | undefined
    isFeatured?: boolean | undefined
  },
): Promise<ProductDto> {
  const product = await findAdminProductById(id)

  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Товар не найден')
  }

  const updated = await updateProduct(id, input)
  return toProductDto(updated)
}

export async function deleteAdminProduct(id: string): Promise<ProductDto> {
  const product = await findAdminProductById(id)

  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Товар не найден')
  }

  const updated = await softDeleteProduct(id)
  return toProductDto(updated)
}

export function toAdminOrderSummary(order: {
  id: string
  userId: string
  totalAmount: { toFixed(digits: number): string }
  status: OrderStatus
  createdAt: Date
  user: { email: string }
  _count: { items: number }
}): AdminOrderSummaryDto {
  return {
    id: order.id,
    userId: order.userId,
    userEmail: order.user.email,
    totalAmount: order.totalAmount.toFixed(2),
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    itemCount: order._count.items,
  }
}

export function toAdminOrderDetail(order: {
  id: string
  userId: string
  totalAmount: { toFixed(digits: number): string }
  status: OrderStatus
  createdAt: Date
  user: { email: string }
  items: Array<{
    id: string
    productId: string
    productNameSnapshot: string
    quantity: number
    price: Prisma.Decimal
  }>
  _count: { items: number }
}): AdminOrderDetailDto {
  return {
    ...toAdminOrderSummary(order),
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      quantity: item.quantity,
      price: item.price.toFixed(2),
      // Деньги считаются в Decimal: float деление копеек даёт расхождения.
      lineTotal: new Prisma.Decimal(item.price).mul(item.quantity).toFixed(2),
    })),
  }
}

export async function getAdminOrders(query: {
  limit: number
  offset: number
  status?: OrderStatus | undefined
}) {
  const page = await listAdminOrders(query)
  return {
    items: page.items.map(toAdminOrderSummary),
    total: page.total,
    limit: query.limit,
    offset: query.offset,
  }
}

export async function getAdminOrderById(id: string): Promise<AdminOrderDetailDto> {
  const order = await getAdminOrder(id)

  if (!order) {
    throw new AppError(404, 'NOT_FOUND', 'Заказ не найден')
  }

  return toAdminOrderDetail(order)
}

export async function changeOrderStatus(
  actorId: string,
  orderId: string,
  status: OrderStatus,
): Promise<AdminOrderDetailDto> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        items: { select: { productId: true, quantity: true } },
      },
    })

    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Заказ не найден')
    }

    if (order.status === status) {
      return
    }

    if (!canTransition(order.status, status)) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'Недопустимый переход статуса заказа')
    }

    const updated = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status },
    })

    if (updated.count !== 1) {
      throw new AppError(409, 'CONFLICT', 'Статус заказа уже изменён')
    }

    if (status === 'CANCELLED') {
      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        })
      }
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'order.status_changed',
        entity: 'order',
        entityId: orderId,
        metadata: { from: order.status, to: status },
      },
    })
  })

  return getAdminOrderById(orderId)
}

export async function getStats(): Promise<AdminStatsDto> {
  return getAdminStats()
}
