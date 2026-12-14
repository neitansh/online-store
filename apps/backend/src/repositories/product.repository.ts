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

interface ProductPageItemRow {
  id: string
  name: string
  description: string | null
  price: ProductSource['price']
  imageUrl: string | null
  stock: number
  isActive: boolean
  category: string
  brand: string | null
  tagline: string | null
  specs: unknown
  isFeatured: boolean
  createdAt: Date
  updatedAt: Date
  total: bigint
}

interface EmptyProductPageRow {
  id: null
  total: bigint
}

type ProductPageRow = ProductPageItemRow | EmptyProductPageRow

function buildProductFilter(query: ProductQuery): Prisma.Sql {
  const conditions: Prisma.Sql[] = [Prisma.sql`"is_active" = true`]

  if (query.category) {
    conditions.push(Prisma.sql`"category" = ${query.category}`)
  }

  if (query.brand) {
    // Prisma использует ILIKE для equals с режимом insensitive; сохраняем семантику.
    conditions.push(Prisma.sql`"brand" ILIKE ${query.brand}`)
  }

  if (query.inStock) {
    conditions.push(Prisma.sql`"stock" > 0`)
  }

  if (query.minPrice) {
    conditions.push(Prisma.sql`"price" >= ${query.minPrice}`)
  }

  if (query.maxPrice) {
    conditions.push(Prisma.sql`"price" <= ${query.maxPrice}`)
  }

  if (query.q) {
    const pattern = `%${query.q}%`
    conditions.push(Prisma.sql`("name" ILIKE ${pattern} OR "description" ILIKE ${pattern})`)
  }

  return Prisma.join(conditions, ' AND ')
}

function buildProductOrder(query: ProductQuery): Prisma.Sql {
  if (query.sort === 'price_asc') {
    return Prisma.sql`"price" ASC, "id" ASC`
  }

  if (query.sort === 'price_desc') {
    return Prisma.sql`"price" DESC, "id" ASC`
  }

  if (query.sort === 'name') {
    return Prisma.sql`"name" ASC, "id" ASC`
  }

  return Prisma.sql`"created_at" DESC, "id" ASC`
}

export async function findActivePage(query: ProductQuery): Promise<ProductPage> {
  const filter = buildProductFilter(query)
  const orderBy = buildProductOrder(query)

  // Страница и total берутся одним SQL в одном снимке БД: это исключает
  // отдельные запросы count/COMMIT и не допускает рассинхронизации total и items.
  const rows = await prisma.$queryRaw<ProductPageRow[]>(
    Prisma.sql`
      SELECT
        p."id",
        p."name",
        p."description",
        p."price",
        p."image_url" AS "imageUrl",
        p."stock",
        p."is_active" AS "isActive",
        p."category",
        p."brand",
        p."tagline",
        p."specs",
        p."is_featured" AS "isFeatured",
        p."created_at" AS "createdAt",
        p."updated_at" AS "updatedAt",
        totals."total"
      FROM (
        SELECT COUNT(*)::bigint AS "total"
        FROM "products"
        WHERE ${filter}
      ) AS totals
      LEFT JOIN LATERAL (
        SELECT
          "id",
          "name",
          "description",
          "price",
          "image_url",
          "stock",
          "is_active",
          "category",
          "brand",
          "tagline",
          "specs",
          "is_featured",
          "created_at",
          "updated_at"
        FROM "products"
        WHERE ${filter}
        ORDER BY ${orderBy}
        LIMIT ${query.limit} OFFSET ${query.offset}
      ) AS p ON true
    `,
  )

  let total = 0
  const items: ProductSource[] = []

  for (const row of rows) {
    total = Number(row.total)

    if (row.id === null) {
      continue
    }

    items.push({
      id: row.id,
      name: row.name,
      description: row.description,
      price: row.price,
      imageUrl: row.imageUrl,
      stock: row.stock,
      isActive: row.isActive,
      category: row.category,
      brand: row.brand,
      tagline: row.tagline,
      specs: row.specs,
      isFeatured: row.isFeatured,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })
  }

  return { items, total }
}

export interface AdminProductQuery {
  limit: number
  offset: number
  status: 'all' | 'active' | 'inactive'
  q?: string | undefined
  category?: string | undefined
  sort?: ProductSort | undefined
}

export async function findAdminPage(query: AdminProductQuery): Promise<ProductPage> {
  const where: Prisma.ProductWhereInput = {}

  if (query.status === 'active') {
    where.isActive = true
  } else if (query.status === 'inactive') {
    where.isActive = false
  }

  if (query.category) {
    where.category = query.category
  }

  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: 'insensitive' } },
      { description: { contains: query.q, mode: 'insensitive' } },
      { brand: { contains: query.q, mode: 'insensitive' } },
    ]
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    query.sort === 'price_asc'
      ? [{ price: 'asc' }, { id: 'asc' }]
      : query.sort === 'price_desc'
        ? [{ price: 'desc' }, { id: 'asc' }]
        : query.sort === 'name'
          ? [{ name: 'asc' }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'asc' }]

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
