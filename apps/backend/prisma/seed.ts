// ---------------------------------------------------------------------------
// Seed-скрипт каталога (идемпотентный).
//
// Запуск: pnpm db:seed  (или prisma db seed — путь задан в prisma7.config.ts)
//
// Принципы:
//  * У каждого демо-товара фиксированный UUID, поэтому повторный запуск
//    обновляет те же строки, а не создаёт новые.
//  * price НЕ входит в update: если каталог уже используется, seed не должен
//    молча переписать цены. Обновляются только name/description/image_url/
//    stock — «наполнение» карточки.
//  * isActive не трогаем: мягко скрытый товар не должен «всплывать» при
//    каждом деплое.
//  * Пароли в коде не хранятся. ADMIN создаётся только при наличии
//    SEED_ADMIN_EMAIL и SEED_ADMIN_PASSWORD (Argon2id), иначе шаг
//    пропускается с сообщением.
// ---------------------------------------------------------------------------

import { config } from 'dotenv'
import argon2 from 'argon2'
import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../src/generated/prisma/client.ts'

config({ path: ['../../.env', '.env'], quiet: true })

const connectionString = process.env['DATABASE_URL']
if (!connectionString) {
  throw new Error('DATABASE_URL не задан: проверьте .env в корне репозитория')
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })

type DemoProduct = {
  id: string
  name: string
  description: string
  price: string
  stock: number
  imageUrl: string
}

// Детерминированные UUID (v4-формат, зафиксированы намеренно).
const demoProducts: DemoProduct[] = [
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e01',
    name: 'Беспроводная мышь Logitech MX Master 3S',
    description:
      'Эргономичная беспроводная мышь с сенсором 8000 DPI, бесшумными кнопками и зарядом до 70 дней. Подключение по Bluetooth и через USB-ресивер Bolt.',
    price: '9990.00',
    stock: 24,
    imageUrl: 'https://cdn.example.com/products/mx-master-3s.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e02',
    name: 'Механическая клавиатура Keychron K8 Pro',
    description:
      'TKL-клавиатура со сменными свитчами, алюминиевой пластиной и поддержкой macOS/Windows. Подсветка RGB, подключение по Bluetooth до трёх устройств.',
    price: '14490.00',
    stock: 12,
    imageUrl: 'https://cdn.example.com/products/keychron-k8-pro.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e03',
    name: 'Монитор Dell UltraSharp U2723QE 27"',
    description:
      '27-дюймовый 4K IPS-монитор с заводской калибровкой, охватом 98% DCI-P3, USB-C 90 Вт и встроенным KVM-переключателем.',
    price: '54990.00',
    stock: 6,
    imageUrl: 'https://cdn.example.com/products/dell-u2723qe.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e04',
    name: 'SSD Samsung 990 PRO 2 ТБ',
    description:
      'NVMe M.2 SSD с интерфейсом PCIe 4.0: до 7450 МБ/с на чтение и 6900 МБ/с на запись. Радиатор в комплекте, ресурс 1200 TBW.',
    price: '21900.00',
    stock: 31,
    imageUrl: 'https://cdn.example.com/products/samsung-990-pro-2tb.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e05',
    name: 'Наушники Sony WH-1000XM5',
    description:
      'Беспроводные наушники с активным шумоподавлением, автономностью до 30 часов и поддержкой LDAC. Складная конструкция и чехол в комплекте.',
    price: '32990.00',
    stock: 15,
    imageUrl: 'https://cdn.example.com/products/sony-wh-1000xm5.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e06',
    name: 'Веб-камера Logitech Brio 500',
    description:
      'Full HD 1080p при 30 к/с, автофокус и встроенный датчик освещённости с коррекцией RightLight 4. Крепление на монитор и штатив.',
    price: '8990.00',
    stock: 18,
    imageUrl: 'https://cdn.example.com/products/logitech-brio-500.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e07',
    name: 'Док-станция Anker 575 USB-C 12-в-1',
    description:
      'Хаб с двумя HDMI, DisplayPort, гигабитным Ethernet, кардридером SD/microSD и зарядкой ноутбука до 85 Вт.',
    price: '12990.00',
    stock: 9,
    imageUrl: 'https://cdn.example.com/products/anker-575.jpg',
  },
  {
    id: '3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e08',
    name: 'Коврик для стола Nordik Felt 900×400',
    description:
      'Двухсторонний коврик из войлока и натуральной пробки, нескользящая основа. Защищает стол и приглушает шум клавиатуры.',
    price: '3490.00',
    stock: 42,
    imageUrl: 'https://cdn.example.com/products/nordik-felt-deskmat.jpg',
  },
]

async function seedProducts(): Promise<number> {
  for (const product of demoProducts) {
    // price намеренно отсутствует в update — цены существующих товаров
    // не перезаписываются повторным запуском.
    await prisma.product.upsert({
      where: { id: product.id },
      create: {
        id: product.id,
        name: product.name,
        description: product.description,
        price: product.price,
        stock: product.stock,
        imageUrl: product.imageUrl,
        isActive: true,
      },
      update: {
        name: product.name,
        description: product.description,
        imageUrl: product.imageUrl,
        stock: product.stock,
      },
    })
  }

  return demoProducts.length
}

async function seedAdmin(): Promise<'created' | 'updated' | 'skipped'> {
  const email = process.env['SEED_ADMIN_EMAIL']?.trim().toLowerCase()
  const password = process.env['SEED_ADMIN_PASSWORD']

  if (!email || !password) {
    console.log(
      '[seed] SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD не заданы — администратор не создаётся.',
    )
    return 'skipped'
  }

  if (password.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD должен содержать не менее 12 символов')
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  })

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })

  await prisma.user.upsert({
    where: { email },
    create: { email, passwordHash, role: 'ADMIN' },
    // Пароль существующего администратора не перевыпускаем при каждом деплое.
    update: { role: 'ADMIN' },
  })

  return existing ? 'updated' : 'created'
}

async function main(): Promise<void> {
  const productCount = await seedProducts()
  const admin = await seedAdmin()

  const [totalProducts, activeProducts] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { isActive: true } }),
  ])

  console.log(
    `[seed] товаров обработано: ${productCount}; в каталоге всего: ${totalProducts} (активных: ${activeProducts})`,
  )
  console.log(`[seed] администратор: ${admin}`)
}

main()
  .catch((error: unknown) => {
    console.error('[seed] ошибка:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
