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
import { passwordSchema } from '../src/models/validation/auth.ts'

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
  tagline: string
  price: string
  stock: number
  imageUrl: string
  category: string
  brand: string
  specs: Record<string, string>
  isFeatured: boolean
}

const demoProducts: DemoProduct[] = [
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e01",
    "name": "VECTOR 1",
    "description": "Собственная сборка PC STORE на Ryzen 7 9800X3D и GeForce RTX 5080. Рассчитана на 4K-игры, 3D и локальные ИИ-модели; тихий контур Arctic и корпус Fractal North.",
    "tagline": "Тихая мощность на реальных компонентах.",
    "price": "289000.00",
    "stock": 4,
    "imageUrl": "/products/catalog/01-vector-1.webp",
    "category": "PREBUILT",
    "brand": "PC STORE",
    "specs": {
      "cpu": "AMD Ryzen 7 9800X3D",
      "gpu": "ASUS TUF Gaming GeForce RTX 5080 16GB OC",
      "ram": "32 ГБ Kingston Fury Beast DDR5-6000",
      "storage": "2 ТБ Samsung 990 Pro",
      "motherboard": "MSI MAG B850 Tomahawk MAX WiFi",
      "cooling": "Arctic Liquid Freezer III 360",
      "psu": "Corsair RM850x SHIFT 850 Вт",
      "case": "Fractal Design North"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e02",
    "name": "MONOLITH X",
    "description": "Флагманская сборка на Ryzen 9 9950X3D и GeForce RTX 5090. Для 4K, трассировки лучей, монтажа и тяжёлых вычислений; контур NZXT Kraken Elite 360.",
    "tagline": "Предел, собранный вручную.",
    "price": "579000.00",
    "stock": 2,
    "imageUrl": "/products/catalog/02-monolith-x.webp",
    "category": "PREBUILT",
    "brand": "PC STORE",
    "specs": {
      "cpu": "AMD Ryzen 9 9950X3D",
      "gpu": "ASUS ROG Astral GeForce RTX 5090 32GB OC",
      "ram": "64 ГБ G.Skill Trident Z5 Neo DDR5-6000",
      "storage": "4 ТБ Samsung 990 Pro",
      "motherboard": "ASUS ROG Strix X870E-E Gaming WiFi",
      "cooling": "NZXT Kraken Elite 360 RGB",
      "psu": "Corsair RM1200x SHIFT 1200 Вт",
      "case": "Lian Li O11 Dynamic EVO"
    },
    "isFeatured": true
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e03",
    "name": "APERTURE S",
    "description": "Компактная рабочая станция на Intel Core Ultra 7 265K и GeForce RTX 5070 Ti. Для архитекторов, разработчиков и создателей контента.",
    "tagline": "Большая мощность. Малый след.",
    "price": "389000.00",
    "stock": 3,
    "imageUrl": "/products/catalog/03-aperture-s.webp",
    "category": "PREBUILT",
    "brand": "PC STORE",
    "specs": {
      "cpu": "Intel Core Ultra 7 265K",
      "gpu": "ASUS TUF Gaming GeForce RTX 5070 Ti 16GB OC",
      "ram": "32 ГБ Corsair Vengeance DDR5-6400",
      "storage": "2 ТБ WD Black SN850X",
      "motherboard": "ASUS ROG Strix Z890-A Gaming WiFi",
      "cooling": "be quiet! Dark Rock Elite",
      "psu": "Corsair RM850x SHIFT 850 Вт",
      "case": "Fractal Design North"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e04",
    "name": "ASUS ROG Astral GeForce RTX 5090 OC",
    "description": "32 ГБ GDDR7, четырёхвентиляторное охлаждение и усиленное питание для 4K, трассировки лучей и локального ИИ.",
    "tagline": "32 ГБ GDDR7. Флагман без компромиссов.",
    "price": "219990.00",
    "stock": 3,
    "imageUrl": "/products/catalog/04-asus-rog-astral-geforce-rtx-5090-oc.webp",
    "category": "GPU",
    "brand": "ASUS",
    "specs": {
      "memory": "32 ГБ GDDR7",
      "interface": "PCIe 5.0 x16",
      "length": "358 мм",
      "power": "575 Вт",
      "ports": "3 × DisplayPort 2.1b, HDMI 2.1b"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e05",
    "name": "AMD Ryzen 7 9800X3D",
    "description": "8 ядер Zen 5 с 3D V-Cache второго поколения. Один из лучших процессоров для игр и сбалансированных рабочих станций.",
    "tagline": "Кэш, который чувствуется.",
    "price": "44990.00",
    "stock": 12,
    "imageUrl": "/products/catalog/05-amd-ryzen-7-9800x3d.webp",
    "category": "CPU",
    "brand": "AMD",
    "specs": {
      "cores": "8 ядер",
      "threads": "16 потоков",
      "socket": "AM5",
      "boost": "до 5,2 ГГц",
      "tdp": "120 Вт",
      "cache": "96 МБ L3"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e06",
    "name": "MSI MAG B850 Tomahawk MAX WiFi",
    "description": "ATX-плата на B850 с усиленным питанием, PCIe 5.0, Wi-Fi 7 и удобным расположением разъёмов M.2.",
    "tagline": "Основание для серьёзной сборки.",
    "price": "24990.00",
    "stock": 9,
    "imageUrl": "/products/catalog/06-msi-mag-b850-tomahawk-max-wifi.webp",
    "category": "MOTHERBOARD",
    "brand": "MSI",
    "specs": {
      "socket": "AM5",
      "chipset": "B850",
      "formFactor": "ATX",
      "memory": "4 × DDR5",
      "m2": "3 × M.2",
      "lan": "2,5 Гбит/с"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e07",
    "name": "Kingston Fury Beast 32GB DDR5-6000 CL30",
    "description": "Комплект 2 × 16 ГБ с профилем EXPO/XMP и низкопрофильным радиатором. Для игр, разработки и многозадачности.",
    "tagline": "32 ГБ без пауз.",
    "price": "11990.00",
    "stock": 18,
    "imageUrl": "/products/catalog/07-kingston-fury-beast-32gb-ddr5-6000-cl30.webp",
    "category": "MEMORY",
    "brand": "Kingston",
    "specs": {
      "type": "DDR5",
      "capacity": "32 ГБ",
      "speed": "6000 МТ/с",
      "modules": "2 × 16 ГБ",
      "profile": "EXPO / XMP"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e08",
    "name": "Fractal Design North",
    "description": "Mid-Tower с деревянной передней панелью, продуманной фильтрацией и поддержкой длинных видеокарт.",
    "tagline": "Тишина как конструкция.",
    "price": "16990.00",
    "stock": 11,
    "imageUrl": "/products/catalog/08-fractal-design-north.webp",
    "category": "CASE",
    "brand": "Fractal Design",
    "specs": {
      "formFactor": "ATX / mATX",
      "gpuLength": "до 355 мм",
      "coolerHeight": "до 170 мм",
      "volume": "45 л",
      "material": "дерево / сталь"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e09",
    "name": "Arctic Liquid Freezer III 360",
    "description": "СЖО 360 мм с тремя вентиляторами P12 и медным радиатором. Эффективное охлаждение без лишнего шума.",
    "tagline": "Тепло уходит. Остаётся тишина.",
    "price": "11990.00",
    "stock": 8,
    "imageUrl": "/products/catalog/09-arctic-liquid-freezer-iii-360.webp",
    "category": "COOLING",
    "brand": "Arctic",
    "specs": {
      "type": "СЖО",
      "radiator": "360 мм",
      "fans": "3 × 120 мм",
      "sockets": "AM5 / LGA1851",
      "tdp": "до 350 Вт"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e10",
    "name": "AMD Ryzen 9 9950X3D",
    "description": "16 ядер и 32 потока с 3D V-Cache. Для рендера, компиляции, симуляций и игр на максимальных настройках.",
    "tagline": "16 ядер. Два характера.",
    "price": "74990.00",
    "stock": 5,
    "imageUrl": "/products/catalog/10-amd-ryzen-9-9950x3d.webp",
    "category": "CPU",
    "brand": "AMD",
    "specs": {
      "cores": "16 ядер",
      "threads": "32 потока",
      "socket": "AM5",
      "boost": "до 5,7 ГГц",
      "tdp": "170 Вт",
      "cache": "144 МБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e11",
    "name": "AMD Ryzen 5 9600X",
    "description": "6 ядер Zen 5 с высокой однопоточной производительностью и умеренным теплопакетом. Для игр и повседневной работы.",
    "tagline": "Точность в шести ядрах.",
    "price": "24990.00",
    "stock": 15,
    "imageUrl": "/products/catalog/11-amd-ryzen-5-9600x.webp",
    "category": "CPU",
    "brand": "AMD",
    "specs": {
      "cores": "6 ядер",
      "threads": "12 потоков",
      "socket": "AM5",
      "boost": "до 5,4 ГГц",
      "tdp": "65 Вт",
      "cache": "38 МБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e12",
    "name": "Intel Core Ultra 9 285K",
    "description": "24 ядра для тяжёлой многопоточной работы, 3D и локальных вычислений. Платформа LGA1851.",
    "tagline": "Максимум для рабочих задач.",
    "price": "64990.00",
    "stock": 7,
    "imageUrl": "/products/catalog/12-intel-core-ultra-9-285k.webp",
    "category": "CPU",
    "brand": "Intel",
    "specs": {
      "cores": "24 ядра",
      "threads": "24 потока",
      "socket": "LGA1851",
      "boost": "до 5,7 ГГц",
      "tdp": "125 Вт",
      "cache": "36 МБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e13",
    "name": "Intel Core Ultra 7 265K",
    "description": "20 ядер для игр, монтажа и разработки. Хороший баланс производительности и энергопотребления.",
    "tagline": "Универсальный рабочий инструмент.",
    "price": "42990.00",
    "stock": 9,
    "imageUrl": "/products/catalog/13-intel-core-ultra-7-265k.webp",
    "category": "CPU",
    "brand": "Intel",
    "specs": {
      "cores": "20 ядер",
      "threads": "20 потоков",
      "socket": "LGA1851",
      "boost": "до 5,5 ГГц",
      "tdp": "125 Вт",
      "cache": "30 МБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e14",
    "name": "Intel Core Ultra 5 245K",
    "description": "14 ядер для игровых и рабочих сборок среднего класса. Платформа LGA1851 с PCIe 5.0.",
    "tagline": "Баланс без лишнего.",
    "price": "29990.00",
    "stock": 10,
    "imageUrl": "/products/catalog/14-intel-core-ultra-5-245k.webp",
    "category": "CPU",
    "brand": "Intel",
    "specs": {
      "cores": "14 ядер",
      "threads": "14 потоков",
      "socket": "LGA1851",
      "boost": "до 5,2 ГГц",
      "tdp": "125 Вт",
      "cache": "24 МБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e15",
    "name": "MSI GeForce RTX 5080 16G Gaming Trio OC",
    "description": "16 ГБ GDDR7, трёхвентиляторный контур и заводской разгон для 4K-игр и творческих задач.",
    "tagline": "16 ГБ GDDR7 для 4K.",
    "price": "119990.00",
    "stock": 6,
    "imageUrl": "/products/catalog/15-msi-geforce-rtx-5080-16g-gaming-trio-oc.webp",
    "category": "GPU",
    "brand": "MSI",
    "specs": {
      "memory": "16 ГБ GDDR7",
      "interface": "PCIe 5.0 x16",
      "length": "338 мм",
      "power": "360 Вт",
      "ports": "3 × DisplayPort 2.1b, HDMI 2.1b"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e16",
    "name": "ASUS TUF Gaming GeForce RTX 5070 Ti 16GB OC",
    "description": "16 ГБ GDDR7 и усиленное охлаждение TUF для долгих игровых сессий и рендера.",
    "tagline": "Рабочая лошадка для 1440p.",
    "price": "84990.00",
    "stock": 8,
    "imageUrl": "/products/catalog/16-asus-tuf-gaming-geforce-rtx-5070-ti-16gb-oc.webp",
    "category": "GPU",
    "brand": "ASUS",
    "specs": {
      "memory": "16 ГБ GDDR7",
      "interface": "PCIe 5.0 x16",
      "length": "348 мм",
      "power": "300 Вт",
      "ports": "3 × DisplayPort 2.1b, HDMI 2.1b"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e17",
    "name": "Gigabyte GeForce RTX 5070 Windforce OC 12G",
    "description": "12 ГБ GDDR7, компактный трёхвентиляторный корпус и заводской разгон для 1440p.",
    "tagline": "Тихая графика для 1440p.",
    "price": "59990.00",
    "stock": 10,
    "imageUrl": "/products/catalog/17-gigabyte-geforce-rtx-5070-windforce-oc-12g.webp",
    "category": "GPU",
    "brand": "Gigabyte",
    "specs": {
      "memory": "12 ГБ GDDR7",
      "interface": "PCIe 5.0 x16",
      "length": "302 мм",
      "power": "250 Вт",
      "ports": "3 × DisplayPort 2.1b, HDMI 2.1b"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e18",
    "name": "Sapphire Nitro+ Radeon RX 9070 XT",
    "description": "16 ГБ GDDR6 и мощный контур Nitro+ для трассировки лучей и вычислений на GPU.",
    "tagline": "Красный флагман для 4K.",
    "price": "74990.00",
    "stock": 7,
    "imageUrl": "/products/catalog/18-sapphire-nitro-radeon-rx-9070-xt.webp",
    "category": "GPU",
    "brand": "Sapphire",
    "specs": {
      "memory": "16 ГБ GDDR6",
      "interface": "PCIe 5.0 x16",
      "length": "330 мм",
      "power": "304 Вт",
      "ports": "2 × DisplayPort 2.1, HDMI 2.1b"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e19",
    "name": "PowerColor Hellhound Radeon RX 9070",
    "description": "16 ГБ GDDR6 с тихим охлаждением и подсветкой. Для 1440p и рабочих GPU-задач.",
    "tagline": "Тихий Radeon для 1440p.",
    "price": "64990.00",
    "stock": 6,
    "imageUrl": "/products/catalog/19-powercolor-hellhound-radeon-rx-9070.webp",
    "category": "GPU",
    "brand": "PowerColor",
    "specs": {
      "memory": "16 ГБ GDDR6",
      "interface": "PCIe 5.0 x16",
      "length": "320 мм",
      "power": "220 Вт",
      "ports": "2 × DisplayPort 2.1, HDMI 2.1b"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e20",
    "name": "ASUS ROG Strix X870E-E Gaming WiFi",
    "description": "Флагманская AM5-плата с PCIe 5.0, USB4, Wi-Fi 7 и двумя портами 5 Гбит Ethernet.",
    "tagline": "Платформа без узких мест.",
    "price": "44990.00",
    "stock": 4,
    "imageUrl": "/products/catalog/20-asus-rog-strix-x870e-e-gaming-wifi.webp",
    "category": "MOTHERBOARD",
    "brand": "ASUS",
    "specs": {
      "socket": "AM5",
      "chipset": "X870E",
      "formFactor": "ATX",
      "memory": "4 × DDR5",
      "m2": "5 × M.2",
      "lan": "5 Гбит/с"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e21",
    "name": "Gigabyte X870 Aorus Elite WiFi7",
    "description": "X870 с усиленным питанием, PCIe 5.0 и Wi-Fi 7 для производительных AM5-сборок.",
    "tagline": "Основа для AM5.",
    "price": "29990.00",
    "stock": 6,
    "imageUrl": "/products/catalog/21-gigabyte-x870-aorus-elite-wifi7.webp",
    "category": "MOTHERBOARD",
    "brand": "Gigabyte",
    "specs": {
      "socket": "AM5",
      "chipset": "X870",
      "formFactor": "ATX",
      "memory": "4 × DDR5",
      "m2": "3 × M.2",
      "lan": "2,5 Гбит/с"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e22",
    "name": "ASRock B850 Steel Legend WiFi",
    "description": "ATX-плата B850 с PCIe 5.0, Wi-Fi 7 и светлым металлическим оформлением.",
    "tagline": "Стальной характер.",
    "price": "21990.00",
    "stock": 7,
    "imageUrl": "/products/catalog/22-asrock-b850-steel-legend-wifi.webp",
    "category": "MOTHERBOARD",
    "brand": "ASRock",
    "specs": {
      "socket": "AM5",
      "chipset": "B850",
      "formFactor": "ATX",
      "memory": "4 × DDR5",
      "m2": "3 × M.2",
      "lan": "2,5 Гбит/с"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e23",
    "name": "ASUS TUF Gaming B650-PLUS WiFi",
    "description": "Проверенная AM5-плата с Wi-Fi 6, PCIe 4.0 и запасом питания для Ryzen 7000/9000.",
    "tagline": "Надёжная база AM5.",
    "price": "15990.00",
    "stock": 8,
    "imageUrl": "/products/catalog/23-asus-tuf-gaming-b650-plus-wifi.webp",
    "category": "MOTHERBOARD",
    "brand": "ASUS",
    "specs": {
      "socket": "AM5",
      "chipset": "B650",
      "formFactor": "ATX",
      "memory": "4 × DDR5",
      "m2": "2 × M.2",
      "lan": "2,5 Гбит/с"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e24",
    "name": "Corsair Vengeance 32GB DDR5-6000 CL30",
    "description": "Комплект 2 × 16 ГБ с профилем EXPO и низким профилем радиатора.",
    "tagline": "Память для Ryzen.",
    "price": "12490.00",
    "stock": 14,
    "imageUrl": "/products/catalog/24-corsair-vengeance-32gb-ddr5-6000-cl30.webp",
    "category": "MEMORY",
    "brand": "Corsair",
    "specs": {
      "type": "DDR5",
      "capacity": "32 ГБ",
      "speed": "6000 МТ/с",
      "modules": "2 × 16 ГБ",
      "profile": "EXPO / XMP"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e25",
    "name": "G.Skill Trident Z5 Neo RGB 32GB DDR5-6000 CL30",
    "description": "Подобранный комплект 2 × 16 ГБ для AM5 с EXPO и адресуемой RGB-подсветкой.",
    "tagline": "Свет и скорость.",
    "price": "14990.00",
    "stock": 10,
    "imageUrl": "/products/catalog/25-g-skill-trident-z5-neo-rgb-32gb-ddr5-6000-cl30.webp",
    "category": "MEMORY",
    "brand": "G.Skill",
    "specs": {
      "type": "DDR5",
      "capacity": "32 ГБ",
      "speed": "6000 МТ/с",
      "modules": "2 × 16 ГБ",
      "profile": "EXPO"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e26",
    "name": "Crucial Pro 64GB DDR5-5600",
    "description": "Комплект 2 × 32 ГБ без подсветки для рабочих станций и виртуализации.",
    "tagline": "Больше памяти. Меньше пауз.",
    "price": "21990.00",
    "stock": 8,
    "imageUrl": "/products/catalog/26-crucial-pro-64gb-ddr5-5600.webp",
    "category": "MEMORY",
    "brand": "Crucial",
    "specs": {
      "type": "DDR5",
      "capacity": "64 ГБ",
      "speed": "5600 МТ/с",
      "modules": "2 × 32 ГБ",
      "profile": "JEDEC"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e27",
    "name": "TeamGroup T-Force Delta RGB 32GB DDR5-6400",
    "description": "Комплект 2 × 16 ГБ с высокой частотой и RGB-диффузором для игровых сборок.",
    "tagline": "Скорость в деталях.",
    "price": "13990.00",
    "stock": 12,
    "imageUrl": "/products/catalog/27-teamgroup-t-force-delta-rgb-32gb-ddr5-6400.webp",
    "category": "MEMORY",
    "brand": "TeamGroup",
    "specs": {
      "type": "DDR5",
      "capacity": "32 ГБ",
      "speed": "6400 МТ/с",
      "modules": "2 × 16 ГБ",
      "profile": "EXPO / XMP"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e28",
    "name": "Samsung 990 Pro 2TB",
    "description": "NVMe PCIe 4.0 с высокой случайной производительностью и контроллером Samsung. Для системы, игр и рабочих проектов.",
    "tagline": "Скорость без ожидания.",
    "price": "16990.00",
    "stock": 15,
    "imageUrl": "/products/catalog/28-samsung-990-pro-2tb.webp",
    "category": "STORAGE",
    "brand": "Samsung",
    "specs": {
      "type": "NVMe PCIe 4.0",
      "capacity": "2 ТБ",
      "interface": "M.2 2280",
      "speed": "до 7450 МБ/с",
      "formFactor": "M.2",
      "tbw": "1200 ТБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e29",
    "name": "WD Black SN850X 2TB",
    "description": "NVMe PCIe 4.0 для игр и работы с большими файлами. Оптимизирован для продолжительных нагрузок.",
    "tagline": "Игровой запас.",
    "price": "15490.00",
    "stock": 16,
    "imageUrl": "/products/catalog/29-wd-black-sn850x-2tb.webp",
    "category": "STORAGE",
    "brand": "Western Digital",
    "specs": {
      "type": "NVMe PCIe 4.0",
      "capacity": "2 ТБ",
      "interface": "M.2 2280",
      "speed": "до 7300 МБ/с",
      "formFactor": "M.2",
      "tbw": "1200 ТБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e30",
    "name": "Crucial T705 2TB",
    "description": "NVMe PCIe 5.0 с радиатором для максимальной скорости последовательных операций.",
    "tagline": "PCIe 5.0 без компромиссов.",
    "price": "24990.00",
    "stock": 7,
    "imageUrl": "/products/catalog/30-crucial-t705-2tb.webp",
    "category": "STORAGE",
    "brand": "Crucial",
    "specs": {
      "type": "NVMe PCIe 5.0",
      "capacity": "2 ТБ",
      "interface": "M.2 2280",
      "speed": "до 14 500 МБ/с",
      "formFactor": "M.2",
      "tbw": "1200 ТБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e31",
    "name": "Kingston KC3000 2TB",
    "description": "NVMe PCIe 4.0 с тонким графеновым радиатором и стабильной производительностью.",
    "tagline": "Быстрый и компактный.",
    "price": "13990.00",
    "stock": 12,
    "imageUrl": "/products/catalog/31-kingston-kc3000-2tb.webp",
    "category": "STORAGE",
    "brand": "Kingston",
    "specs": {
      "type": "NVMe PCIe 4.0",
      "capacity": "2 ТБ",
      "interface": "M.2 2280",
      "speed": "до 7000 МБ/с",
      "formFactor": "M.2",
      "tbw": "1600 ТБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e32",
    "name": "Seagate FireCuda 530 2TB",
    "description": "NVMe PCIe 4.0 с радиатором и высоким ресурсом для игровых и рабочих сборок.",
    "tagline": "Ресурс для больших проектов.",
    "price": "15990.00",
    "stock": 9,
    "imageUrl": "/products/catalog/32-seagate-firecuda-530-2tb.webp",
    "category": "STORAGE",
    "brand": "Seagate",
    "specs": {
      "type": "NVMe PCIe 4.0",
      "capacity": "2 ТБ",
      "interface": "M.2 2280",
      "speed": "до 7300 МБ/с",
      "formFactor": "M.2",
      "tbw": "2550 ТБ"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e33",
    "name": "Lian Li O11 Dynamic EVO",
    "description": "Двухкамерный корпус с панорамным стеклом и гибкой компоновкой для мощных сборок.",
    "tagline": "Стекло. Металл. Простор.",
    "price": "18990.00",
    "stock": 8,
    "imageUrl": "/products/catalog/33-lian-li-o11-dynamic-evo.webp",
    "category": "CASE",
    "brand": "Lian Li",
    "specs": {
      "formFactor": "ATX / mATX",
      "gpuLength": "до 420 мм",
      "coolerHeight": "до 167 мм",
      "volume": "49 л",
      "material": "алюминий / стекло"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e34",
    "name": "NZXT H7 Flow",
    "description": "Mid-Tower с перфорированной передней панелью и хорошим воздушным потоком.",
    "tagline": "Поток без компромиссов.",
    "price": "14990.00",
    "stock": 10,
    "imageUrl": "/products/catalog/34-nzxt-h7-flow.webp",
    "category": "CASE",
    "brand": "NZXT",
    "specs": {
      "formFactor": "ATX / mATX",
      "gpuLength": "до 410 мм",
      "coolerHeight": "до 185 мм",
      "volume": "48 л",
      "material": "сталь / стекло"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e35",
    "name": "Corsair 4000D Airflow",
    "description": "Компактный Mid-Tower с сетчатой передней панелью и продуманной кабельной организацией.",
    "tagline": "Простая правильная база.",
    "price": "10990.00",
    "stock": 14,
    "imageUrl": "/products/catalog/35-corsair-4000d-airflow.webp",
    "category": "CASE",
    "brand": "Corsair",
    "specs": {
      "formFactor": "ATX / mATX",
      "gpuLength": "до 360 мм",
      "coolerHeight": "до 170 мм",
      "volume": "45 л",
      "material": "сталь / стекло"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e36",
    "name": "be quiet! Dark Base 700",
    "description": "Тихий корпус с шумоизоляцией, регулируемой компоновкой и поддержкой крупных СЖО.",
    "tagline": "Тишина по проекту.",
    "price": "21990.00",
    "stock": 6,
    "imageUrl": "/products/catalog/36-be-quiet-dark-base-700.webp",
    "category": "CASE",
    "brand": "be quiet!",
    "specs": {
      "formFactor": "ATX / mATX",
      "gpuLength": "до 420 мм",
      "coolerHeight": "до 185 мм",
      "volume": "65 л",
      "material": "сталь / стекло"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e37",
    "name": "Noctua NH-D15 G2",
    "description": "Двухбашенный воздушный кулер с двумя вентиляторами NF-A14x25 G2. Для процессоров с высоким TDP.",
    "tagline": "Воздух, который не сдаётся.",
    "price": "16990.00",
    "stock": 9,
    "imageUrl": "/products/catalog/37-noctua-nh-d15-g2.webp",
    "category": "COOLING",
    "brand": "Noctua",
    "specs": {
      "type": "Воздушное",
      "radiator": "2 башни",
      "fans": "2 × 140 мм",
      "sockets": "AM5 / LGA1851",
      "tdp": "до 250 Вт"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e38",
    "name": "NZXT Kraken Elite 360 RGB",
    "description": "СЖО 360 мм с LCD-экраном, тихими вентиляторами и управлением через NZXT CAM.",
    "tagline": "Контроль температуры и стиля.",
    "price": "29990.00",
    "stock": 5,
    "imageUrl": "/products/catalog/38-nzxt-kraken-elite-360-rgb.webp",
    "category": "COOLING",
    "brand": "NZXT",
    "specs": {
      "type": "СЖО",
      "radiator": "360 мм",
      "fans": "3 × 120 мм",
      "sockets": "AM5 / LGA1851",
      "tdp": "до 350 Вт"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e39",
    "name": "Corsair iCUE H150i Elite LCD XT",
    "description": "СЖО 360 мм с IPS-дисплеем и вентиляторами ML RGB ELITE.",
    "tagline": "Охлаждение под контролем.",
    "price": "32990.00",
    "stock": 4,
    "imageUrl": "/products/catalog/39-corsair-icue-h150i-elite-lcd-xt.webp",
    "category": "COOLING",
    "brand": "Corsair",
    "specs": {
      "type": "СЖО",
      "radiator": "360 мм",
      "fans": "3 × 120 мм",
      "sockets": "AM5 / LGA1851",
      "tdp": "до 300 Вт"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e40",
    "name": "Thermalright Peerless Assassin 120 SE",
    "description": "Доступный двухбашенный кулер с высокой эффективностью для игровых и рабочих сборок.",
    "tagline": "Практичный выбор.",
    "price": "4990.00",
    "stock": 20,
    "imageUrl": "/products/catalog/40-thermalright-peerless-assassin-120-se.webp",
    "category": "COOLING",
    "brand": "Thermalright",
    "specs": {
      "type": "Воздушное",
      "radiator": "2 башни",
      "fans": "2 × 120 мм",
      "sockets": "AM5 / LGA1851",
      "tdp": "до 240 Вт"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e41",
    "name": "Corsair RM1000x SHIFT",
    "description": "1000 Вт 80+ Gold с боковым разъёмом кабелей, ATX 3.1 и поддержкой 12V-2x6.",
    "tagline": "Запас питания без лишнего шума.",
    "price": "19990.00",
    "stock": 9,
    "imageUrl": "/products/catalog/41-corsair-rm1000x-shift.webp",
    "category": "PSU",
    "brand": "Corsair",
    "specs": {
      "power": "1000 Вт",
      "certification": "80+ Gold",
      "standard": "ATX 3.1",
      "modular": "полностью модульный",
      "length": "180 мм"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e42",
    "name": "Seasonic Vertex GX-1000",
    "description": "1000 Вт 80+ Gold с ATX 3.0, японскими конденсаторами и тихим режимом.",
    "tagline": "Стабильность на годы.",
    "price": "22990.00",
    "stock": 6,
    "imageUrl": "/products/catalog/42-seasonic-vertex-gx-1000.webp",
    "category": "PSU",
    "brand": "Seasonic",
    "specs": {
      "power": "1000 Вт",
      "certification": "80+ Gold",
      "standard": "ATX 3.0",
      "modular": "полностью модульный",
      "length": "160 мм"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e43",
    "name": "be quiet! Straight Power 12 1000W",
    "description": "1000 Вт 80+ Platinum с тихим вентилятором и кабелями без лишней подсветки.",
    "tagline": "Тишина и запас.",
    "price": "21990.00",
    "stock": 7,
    "imageUrl": "/products/catalog/43-be-quiet-straight-power-12-1000w.webp",
    "category": "PSU",
    "brand": "be quiet!",
    "specs": {
      "power": "1000 Вт",
      "certification": "80+ Platinum",
      "standard": "ATX 3.0",
      "modular": "полностью модульный",
      "length": "160 мм"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e44",
    "name": "MSI MPG A850G PCIE5",
    "description": "850 Вт 80+ Gold с ATX 3.0 и поддержкой современных видеокарт.",
    "tagline": "Питание для мощной сборки.",
    "price": "13990.00",
    "stock": 11,
    "imageUrl": "/products/catalog/44-msi-mpg-a850g-pcie5.webp",
    "category": "PSU",
    "brand": "MSI",
    "specs": {
      "power": "850 Вт",
      "certification": "80+ Gold",
      "standard": "ATX 3.0",
      "modular": "полностью модульный",
      "length": "150 мм"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e45",
    "name": "ASUS ROG Loki 1000W Platinum",
    "description": "1000 Вт 80+ Platinum в формате SFX-L для компактных производительных сборок.",
    "tagline": "Мощность в компактном формате.",
    "price": "27990.00",
    "stock": 5,
    "imageUrl": "/products/catalog/45-asus-rog-loki-1000w-platinum.webp",
    "category": "PSU",
    "brand": "ASUS",
    "specs": {
      "power": "1000 Вт",
      "certification": "80+ Platinum",
      "standard": "ATX 3.0",
      "modular": "полностью модульный",
      "length": "130 мм"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e46",
    "name": "Corsair Vengeance i8200",
    "description": "Готовая система Corsair на Intel Core i9-14900KF и GeForce RTX 5080 с 64 ГБ DDR5 и 4 ТБ SSD.",
    "tagline": "Собрано и протестировано Corsair.",
    "price": "449000.00",
    "stock": 3,
    "imageUrl": "/products/catalog/46-corsair-vengeance-i8200.webp",
    "category": "PREBUILT",
    "brand": "Corsair",
    "specs": {
      "cpu": "Intel Core i9-14900KF",
      "gpu": "NVIDIA GeForce RTX 5080 16 ГБ",
      "ram": "64 ГБ DDR5-6600",
      "storage": "4 ТБ NVMe SSD",
      "cooling": "СЖО 360 мм",
      "psu": "1000 Вт 80+ Gold"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e47",
    "name": "NZXT Player Three",
    "description": "Готовая система NZXT на Ryzen 7 9800X3D и GeForce RTX 5080 в корпусе H6 Flow.",
    "tagline": "Ready to play.",
    "price": "399000.00",
    "stock": 4,
    "imageUrl": "/products/catalog/47-nzxt-player-three.webp",
    "category": "PREBUILT",
    "brand": "NZXT",
    "specs": {
      "cpu": "AMD Ryzen 7 9800X3D",
      "gpu": "NVIDIA GeForce RTX 5080 16 ГБ",
      "ram": "32 ГБ DDR5-6000",
      "storage": "2 ТБ NVMe SSD",
      "cooling": "NZXT Kraken 360",
      "psu": "850 Вт 80+ Gold"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e48",
    "name": "ORIGIN PC Millennium",
    "description": "Конфигурируемая флагманская система ORIGIN PC на Ryzen 9 9950X3D и GeForce RTX 5090.",
    "tagline": "Собрано вручную в ORIGIN PC.",
    "price": "799000.00",
    "stock": 2,
    "imageUrl": "/products/catalog/48-origin-pc-millennium.webp",
    "category": "PREBUILT",
    "brand": "ORIGIN PC",
    "specs": {
      "cpu": "AMD Ryzen 9 9950X3D",
      "gpu": "NVIDIA GeForce RTX 5090 32 ГБ",
      "ram": "64 ГБ DDR5-6000",
      "storage": "4 ТБ NVMe SSD",
      "cooling": "СЖО 420 мм",
      "psu": "1200 Вт 80+ Platinum"
    },
    "isFeatured": false
  },
  {
    "id": "3f1c9a52-6d4e-4b8a-9c71-0a1b2c3d4e49",
    "name": "Corsair Vengeance i7500",
    "description": "Готовая система Corsair на Intel Core i7-14700KF и GeForce RTX 5070 Ti для 1440p и работы.",
    "tagline": "Проверенная конфигурация.",
    "price": "329000.00",
    "stock": 5,
    "imageUrl": "/products/catalog/49-corsair-vengeance-i7500.webp",
    "category": "PREBUILT",
    "brand": "Corsair",
    "specs": {
      "cpu": "Intel Core i7-14700KF",
      "gpu": "NVIDIA GeForce RTX 5070 Ti 16 ГБ",
      "ram": "32 ГБ DDR5-6000",
      "storage": "2 ТБ NVMe SSD",
      "cooling": "СЖО 360 мм",
      "psu": "850 Вт 80+ Gold"
    },
    "isFeatured": false
  }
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
        category: product.category,
        brand: product.brand,
        tagline: product.tagline,
        specs: product.specs,
        isFeatured: product.isFeatured,
      },
      update: {
        name: product.name,
        description: product.description,
        imageUrl: product.imageUrl,
        stock: product.stock,
        category: product.category,
        brand: product.brand,
        tagline: product.tagline,
        specs: product.specs,
        isFeatured: product.isFeatured,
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

  const passwordResult = passwordSchema.safeParse(password)
  if (!passwordResult.success) {
    throw new Error(
      `SEED_ADMIN_PASSWORD: ${passwordResult.error.issues[0]?.message ?? 'некорректный пароль'}`,
    )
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
