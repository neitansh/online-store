/**
 * Публичная точка импорта схем валидации.
 * Доменные схемы лежат в `./validation/*`, чтобы файл не разрастался.
 */
export * from './validation/common.ts'
export * from './validation/auth.ts'
export * from './validation/catalog.ts'
export * from './validation/cart.ts'
export * from './validation/orders.ts'
export * from './validation/admin.ts'
