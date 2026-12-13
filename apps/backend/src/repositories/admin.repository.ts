import type { Prisma } from '../generated/prisma/client.ts'
import type { OrderStatus, UserRole } from '../generated/prisma/enums.ts'
import { prisma } from '#/database/prisma'

export type AdminTx = Prisma.TransactionClient

export interface AdminUserPage {
  items: Array<{
    id: string
    email: string
    role: UserRole
    isBlocked: boolean
    createdAt: Date
    updatedAt: Date
  }>
  total: number
}

export async function listUsers(query: {
  limit: number
  offset: number
  q?: string | undefined
}): Promise<AdminUserPage> {
  const where = query.q ? { email: { contains: query.q, mode: 'insensitive' as const } } : {}

  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        role: true,
        isBlocked: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.user.count({ where }),
  ])

  return { items, total }
}

export async function findAdminUser(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      role: true,
      isBlocked: true,
      createdAt: true,
      updatedAt: true,
    },
  })
}

export async function countAdmins(client: AdminTx = prisma): Promise<number> {
  return client.user.count({ where: { role: 'ADMIN' } })
}

export async function setUserRole(id: string, role: UserRole, client: AdminTx = prisma) {
  return client.user.update({
    where: { id },
    data: { role },
    select: {
      id: true,
      email: true,
      role: true,
      isBlocked: true,
      createdAt: true,
      updatedAt: true,
    },
  })
}

export async function listAdminOrders(query: {
  limit: number
  offset: number
  status?: OrderStatus | undefined
}) {
  const where = query.status ? { status: query.status } : {}

  const [items, total] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      select: {
        id: true,
        userId: true,
        totalAmount: true,
        status: true,
        createdAt: true,
        user: { select: { email: true } },
        _count: { select: { items: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.order.count({ where }),
  ])

  return { items, total }
}

export async function getAdminOrder(id: string) {
  return prisma.order.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      totalAmount: true,
      status: true,
      createdAt: true,
      user: { select: { email: true } },
      items: {
        select: {
          id: true,
          productId: true,
          productNameSnapshot: true,
          quantity: true,
          price: true,
        },
        orderBy: { id: 'asc' },
      },
      _count: { select: { items: true } },
    },
  })
}

export async function createAuditLog(
  entry: {
    actorId: string
    action: string
    entity: string
    entityId: string
    metadata?: unknown
  },
  client: AdminTx = prisma,
): Promise<void> {
  await client.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      metadata: entry.metadata === undefined ? undefined : (entry.metadata as object),
    },
  })
}

export async function getAdminStats() {
  const [users, activeProducts, orders, grouped, revenue] = await prisma.$transaction([
    prisma.user.count(),
    prisma.product.count({ where: { isActive: true } }),
    prisma.order.count(),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.aggregate({
      where: { status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] } },
      _sum: { totalAmount: true },
    }),
  ])

  const ordersByStatus: Record<OrderStatus, number> = {
    PENDING: 0,
    PAID: 0,
    SHIPPED: 0,
    DELIVERED: 0,
    CANCELLED: 0,
  }

  for (const row of grouped) {
    ordersByStatus[row.status] = row._count._all
  }

  return {
    usersCount: users,
    productsCount: activeProducts,
    ordersCount: orders,
    revenue: (revenue._sum.totalAmount ?? 0).toFixed(2),
    ordersByStatus,
  }
}
