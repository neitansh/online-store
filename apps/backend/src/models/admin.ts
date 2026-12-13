import type { OrderStatus, UserRole } from '../generated/prisma/enums.ts'

export interface AdminUserDto {
  id: string
  email: string
  role: UserRole
  isBlocked: boolean
  createdAt: string
  updatedAt: string
}

export interface AdminOrderItemDto {
  id: string
  productId: string
  productNameSnapshot: string
  quantity: number
  price: string
  lineTotal: string
}

export interface AdminOrderSummaryDto {
  id: string
  userId: string
  userEmail: string
  totalAmount: string
  status: OrderStatus
  createdAt: string
  itemCount: number
}

export interface AdminOrderDetailDto extends AdminOrderSummaryDto {
  items: AdminOrderItemDto[]
}

export interface AdminStatsDto {
  usersCount: number
  productsCount: number
  ordersCount: number
  revenue: string
  ordersByStatus: Record<OrderStatus, number>
}
