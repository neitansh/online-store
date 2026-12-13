import { CATEGORY_META, PRODUCT_CATEGORIES, type CategoryDto } from '#/models/catalog'
import { prisma } from '#/database/prisma'

export async function listCategories(): Promise<CategoryDto[]> {
  const groups = await prisma.product.groupBy({
    by: ['category'],
    where: { isActive: true },
    _count: { _all: true },
  })
  const counts = new Map(groups.map((group) => [group.category, group._count._all]))

  return PRODUCT_CATEGORIES.filter((category) => category !== 'OTHER').map((category) => ({
    slug: category,
    ...CATEGORY_META[category],
    count: counts.get(category) ?? 0,
  }))
}
