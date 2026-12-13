export const PRODUCT_CATEGORIES = [
  'PREBUILT', 'GPU', 'CPU', 'MOTHERBOARD', 'MEMORY', 'STORAGE',
  'CASE', 'COOLING', 'PSU', 'PERIPHERAL', 'OTHER',
] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]

interface CategoryMeta {
  label: string
  eyebrow: string
  description: string
}

export const CATEGORY_META: Record<ProductCategory, CategoryMeta> = {
  PREBUILT: { label: 'Готовые сборки', eyebrow: 'SYSTEMS', description: 'Собранные и протестированные рабочие станции.' },
  GPU: { label: 'Видеокарты', eyebrow: 'GRAPHICS', description: 'Графические ускорители для вычислений и изображения.' },
  CPU: { label: 'Процессоры', eyebrow: 'COMPUTE', description: 'Основа вычислительной системы.' },
  MOTHERBOARD: { label: 'Материнские платы', eyebrow: 'PLATFORM', description: 'Платформы с продуманной периферией и питанием.' },
  MEMORY: { label: 'Память', eyebrow: 'MEMORY', description: 'Быстрая и стабильная оперативная память.' },
  STORAGE: { label: 'Накопители', eyebrow: 'STORAGE', description: 'Быстрое хранение рабочих данных.' },
  CASE: { label: 'Корпуса', eyebrow: 'CHASSIS', description: 'Сдержанные корпуса с инженерной логикой.' },
  COOLING: { label: 'Охлаждение', eyebrow: 'THERMALS', description: 'Тихие системы отвода тепла.' },
  PSU: { label: 'Питание', eyebrow: 'POWER', description: 'Стабильная энергия с запасом.' },
  PERIPHERAL: { label: 'Периферия', eyebrow: 'INTERFACE', description: 'Инструменты ежедневной работы.' },
  OTHER: { label: 'Другое', eyebrow: 'OBJECTS', description: 'Другие предметы ателье.' },
}

export interface CategoryDto extends CategoryMeta {
  slug: ProductCategory
  count: number
}
