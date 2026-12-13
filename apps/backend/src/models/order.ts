import type { OrderStatus } from '../generated/prisma/enums.ts'
import type { MoneyValue } from '#/models/cart'

export interface OrderItemSource {
  id: string
  productId: string
  productNameSnapshot: string
  quantity: number
  price: MoneyValue
}

export interface OrderSource {
  id: string
  status: OrderStatus
  totalAmount: MoneyValue
  createdAt: Date
  items: OrderItemSource[]
}

export interface OrderSummarySource {
  id: string
  status: OrderStatus
  totalAmount: MoneyValue
  createdAt: Date
  itemCount: number
}

export interface OrderItemDto {
  id: string
  productId: string
  productNameSnapshot: string
  quantity: number
  price: string
  lineTotal: string
}

export interface OrderDto {
  id: string
  status: OrderStatus
  totalAmount: string
  createdAt: string
  itemCount: number
  items: OrderItemDto[]
}

export interface OrderSummaryDto {
  id: string
  status: OrderStatus
  totalAmount: string
  createdAt: string
  itemCount: number
}

export interface OrderPage {
  items: OrderSummaryDto[]
  total: number
  limit: number
  offset: number
}

export function toOrderItemDto(item: OrderItemSource): OrderItemDto {
  return {
    id: item.id,
    productId: item.productId,
    productNameSnapshot: item.productNameSnapshot,
    quantity: item.quantity,
    price: item.price.toFixed(2),
    lineTotal: item.price.mul(item.quantity).toFixed(2),
  }
}

export function toOrderDto(order: OrderSource): OrderDto {
  return {
    id: order.id,
    status: order.status,
    totalAmount: order.totalAmount.toFixed(2),
    createdAt: order.createdAt.toISOString(),
    itemCount: order.items.length,
    items: order.items.map(toOrderItemDto),
  }
}

export function toOrderSummaryDto(order: OrderSummarySource): OrderSummaryDto {
  return {
    id: order.id,
    status: order.status,
    totalAmount: order.totalAmount.toFixed(2),
    createdAt: order.createdAt.toISOString(),
    itemCount: order.itemCount,
  }
}
