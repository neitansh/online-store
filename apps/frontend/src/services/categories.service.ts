import { apiRequest } from '@/lib/api-client'
import type { CategoryListDto } from '@/types/api'

export function fetchCategories(signal?: AbortSignal): Promise<CategoryListDto> {
  return apiRequest<CategoryListDto>({ url: '/categories', method: 'GET', signal })
}
