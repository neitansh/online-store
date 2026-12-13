import { Prisma } from '../generated/prisma/client.ts'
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
  category: true,
  brand: true,
  tagline: true,
  specs: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} as const

export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'name'

export interface ProductQuery {
  limit: number
  offset: number
  q?: string | undefined
  sort?: ProductSort | undefined
  category?: string | undefined
  brand?: string | undefined
  minPrice?: string | undefined
  maxPrice?: string | undefined
  inStock?: boolean | undefined
}

export interface ProductPage {
  items: ProductSource[]
  total: number
}

export async function findActivePage(query: ProductQuery): Promise<ProductPage> {
  const search = query.q
  const where = {
    isActive: true,
    ...(query.category ? { category: query.category } : {}),
    ...(query.brand ? { brand: { equals: query.brand, mode: 'insensitive' as const } } : {}),
    ...(query.inStock ? { stock: { gt: 0 } } : {}),
    ...((query.minPrice || query.maxPrice) ? {
      price: {
        ...(query.minPrice ? { gte: new Prisma.Decimal(query.minPrice) } : {}),
        ...(query.maxPrice ? { lte: new Prisma.Decimal(query.maxPrice) } : {}),
      },
    } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { description: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  }

  const orderBy =
    query.sort === 'price_asc'
      ? [{ price: 'asc' as const }, { id: 'asc' as const }]
      : query.sort === 'price_desc'
        ? [{ price: 'desc' as const }, { id: 'asc' as const }]
        : query.sort === 'name'
          ? [{ name: 'asc' as const }, { id: 'asc' as const }]
          : [{ createdAt: 'desc' as const }, { id: 'asc' as const }]

  const [items, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      select: productSelect,
      orderBy,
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


export async function findAdminProductById(id: string): Promise<ProductSource | null> {
  return prisma.product.findUnique({
    where: { id },
    select: productSelect,
  })
}

export interface ProductWriteInput {
  name: string
  description: string | null
  price: string
  imageUrl: string | null
  stock: number
  isActive: boolean
  category: string
  brand: string | null
  tagline: string | null
  isFeatured: boolean
}

export async function createProduct(input: ProductWriteInput): Promise<ProductSource> {
  return prisma.product.create({
    data: {
      name: input.name,
      description: input.description,
      price: new Prisma.Decimal(input.price),
      imageUrl: input.imageUrl,
      stock: input.stock,
      isActive: input.isActive,
      category: input.category,
      brand: input.brand,
      tagline: input.tagline,
      isFeatured: input.isFeatured,
    },
    select: productSelect,
  })
}

export async function updateProduct(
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
): Promise<ProductSource> {
  const data: Prisma.ProductUpdateInput = {}

  if (input.name !== undefined) data.name = input.name
  if (input.description !== undefined) data.description = input.description
  if (input.price !== undefined) data.price = new Prisma.Decimal(input.price)
  if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl
  if (input.stock !== undefined) data.stock = input.stock
  if (input.isActive !== undefined) data.isActive = input.isActive
  if (input.category !== undefined) data.category = input.category
  if (input.brand !== undefined) data.brand = input.brand
  if (input.tagline !== undefined) data.tagline = input.tagline
  if (input.isFeatured !== undefined) data.isFeatured = input.isFeatured

  return prisma.product.update({
    where: { id },
    data,
    select: productSelect,
  })
}

export async function softDeleteProduct(id: string): Promise<ProductSource> {
  return prisma.product.update({
    where: { id },
    data: { isActive: false },
    select: productSelect,
  })
}
