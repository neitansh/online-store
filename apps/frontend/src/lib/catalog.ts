import type { ProductCategory, ProductDto } from '@/types/api'

export const CATEGORY_IMAGES: Record<ProductCategory, string> = {
  PREBUILT: '/products/build-vector.webp',
  GPU: '/products/gpu.webp',
  CPU: '/products/cpu.webp',
  MOTHERBOARD: '/products/motherboard.webp',
  MEMORY: '/products/memory.webp',
  STORAGE: '/products/storage.webp',
  CASE: '/products/case.webp',
  COOLING: '/products/cooling.webp',
  PSU: '/products/psu.webp',
  PERIPHERAL: '/products/cpu.webp',
  OTHER: '/products/hero-system.webp',
}

export const SPEC_LABELS: Record<string, string> = {
  cpu: 'Процессор',
  gpu: 'Графика',
  ram: 'Память',
  storage: 'Накопитель',
  motherboard: 'Плата',
  psu: 'Питание',
  cooling: 'Охлаждение',
  case: 'Корпус',
  memory: 'Память',
  interface: 'Интерфейс',
  length: 'Длина',
  power: 'Питание',
  ports: 'Порты',
  cores: 'Ядра',
  threads: 'Потоки',
  socket: 'Сокет',
  boost: 'Частота',
  tdp: 'TDP',
  chipset: 'Чипсет',
  formFactor: 'Форм-фактор',
  m2: 'M.2',
  type: 'Тип',
  capacity: 'Объём',
  speed: 'Скорость',
  modules: 'Модули',
  profile: 'Профиль',
  gpuLength: 'Видеокарта',
  coolerHeight: 'Кулер',
  volume: 'Объём',
  material: 'Материал',
  radiator: 'Радиатор',
  fans: 'Вентиляторы',
  sockets: 'Сокеты',
  cache: 'Кэш',
  lan: 'Сеть',
  tbw: 'Ресурс записи',
  certification: 'Сертификат',
  standard: 'Стандарт',
  modular: 'Модульность',
}

export function specLabel(key: string): string {
  return SPEC_LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').toUpperCase()
}

export function keySpecs(specs: Record<string, string> | null, keys: string[]): string[] {
  if (!specs) return []
  return keys.flatMap((key) => (specs[key] ? [`${specLabel(key)} — ${specs[key]}`] : []))
}

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  PREBUILT: 'Готовые сборки', GPU: 'Видеокарты', CPU: 'Процессоры',
  MOTHERBOARD: 'Материнские платы', MEMORY: 'Память', STORAGE: 'Накопители',
  CASE: 'Корпуса', COOLING: 'Охлаждение', PSU: 'Питание',
  PERIPHERAL: 'Периферия', OTHER: 'Другое',
}

function normalizeSummary(value: string | null | undefined): string {
  return value?.replace(/\s+/g, ' ').trim() ?? ''
}

/** Описание карточки: содержательный description, без дублирования tagline. */
export function productSummary(
  product: Pick<ProductDto, 'description' | 'tagline'>,
): string | null {
  const description = normalizeSummary(product.description)
  const tagline = normalizeSummary(product.tagline)

  if (description.length > 0 && description !== tagline) {
    return description
  }

  return tagline.length > 0 ? tagline : null
}
