export type ErrorCode =
  | 'INVALID_JSON'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'INTERNAL_SERVER_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'CART_EMPTY'
  | 'OUT_OF_STOCK'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVALID_ORDER_STATUS'
  | 'CSRF_TOKEN_INVALID'
  | 'CSRF_ORIGIN_MISMATCH'
  | 'CSRF_CROSS_SITE'

export type ClientErrorCode = 'INVALID_RESPONSE' | 'NETWORK_ERROR' | 'TIMEOUT' | 'CANCELED'

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface ApiMeta {
  requestId: string
  timestamp: string
  pagination: Pagination | null
}

export interface ApiSuccess<T> {
  success: true
  data: T
  error: null
  meta: ApiMeta
}

export interface ApiErrorBody {
  code: ErrorCode
  message: string
  details: unknown
}

export interface ApiErrorEnvelope {
  success: false
  data: null
  error: ApiErrorBody
  meta: ApiMeta
}

export type ApiEnvelope<T> = ApiSuccess<T> | ApiErrorEnvelope

export type UserRole = 'USER' | 'ADMIN'

export interface UserDto {
  id: string
  email: string
  role: UserRole
  createdAt: string
  updatedAt: string
}

export interface UserResponse {
  user: UserDto
}

export type ProductCategory =
  | 'PREBUILT'
  | 'GPU'
  | 'CPU'
  | 'MOTHERBOARD'
  | 'MEMORY'
  | 'STORAGE'
  | 'CASE'
  | 'COOLING'
  | 'PSU'
  | 'PERIPHERAL'
  | 'OTHER'

export interface CategoryDto {
  slug: ProductCategory
  label: string
  eyebrow: string
  description: string
  count: number
}

export interface CategoryListDto {
  items: CategoryDto[]
}

export const PRODUCT_CATEGORIES: readonly ProductCategory[] = ['PREBUILT','GPU','CPU','MOTHERBOARD','MEMORY','STORAGE','CASE','COOLING','PSU','PERIPHERAL','OTHER']

export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'name'

export const PRODUCT_SORTS: readonly ProductSort[] = ['newest', 'price_asc', 'price_desc', 'name']

export interface ProductDto {
  id: string
  name: string
  description: string | null
  price: string
  imageUrl: string | null
  stock: number
  isActive: boolean
  category: ProductCategory
  brand: string | null
  tagline: string | null
  specs: Record<string, string> | null
  isFeatured: boolean
  createdAt: string
  updatedAt: string
}

export interface ProductResponse {
  product: ProductDto
}

export interface ProductListDto {
  items: ProductDto[]
  total: number
}

export interface ProductListQuery {
  limit?: number
  offset?: number
  q?: string
  sort?: ProductSort
  category?: ProductCategory
  brand?: string
  minPrice?: string
  maxPrice?: string
  inStock?: boolean
}

export interface CartItemDto {
  id: string
  productId: string
  name: string
  imageUrl: string | null
  price: string
  quantity: number
  stock: number
  lineTotal: string
}

export interface CartDto {
  items: CartItemDto[]
  totalQuantity: number
  totalAmount: string
}

export type OrderStatus = 'PENDING' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'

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

export interface OrderResponse {
  order: OrderDto
}

export interface OrderListDto {
  items: OrderDto[]
  total: number
  limit: number
  offset: number
}

export interface OrderListQuery {
  limit?: number
  offset?: number
  status?: OrderStatus
}

export interface AdminUserListDto {
  items: UserDto[]
  total: number
}

export interface AdminStatsDto {
  usersCount: number
  productsCount: number
  ordersCount: number
  revenue: string
  ordersByStatus: Partial<Record<OrderStatus, number>>
}

export interface AdminProductInput {
  name: string
  description: string | null
  price: string
  imageUrl: string | null
  stock: number
  isActive: boolean
  category?: ProductCategory
  brand?: string | null
  tagline?: string | null
  isFeatured?: boolean
}

export type AdminProductUpdateInput = Partial<AdminProductInput>

export type AdminProductStatus = 'all' | 'active' | 'inactive'

export interface AdminProductListQuery {
  limit?: number
  offset?: number
  status?: AdminProductStatus
  q?: string
}
