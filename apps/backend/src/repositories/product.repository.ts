import { prisma } from '#/database/prisma'
import type { ProductSource } from '#/models/product'

const productSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  imageUrl: true,
  stock: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const

export interface ProductQuery {
  limit: number
  offset: number
  q?: string | undefined
}

export interface ProductPage {
  items: ProductSource[]
  total: number
}

export async function findActivePage(query: ProductQuery): Promise<ProductPage> {
  const search = query.q
  const where = {
    isActive: true,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { description: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  }

  const [items, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      select: productSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.product.count({ where }),
  ])

  return { items, total }
}

export async function findActiveById(id: string): Promise<ProductSource | null> {
  return prisma.product.findFirst({
    where: { id, isActive: true },
    select: productSelect,
  })
}
