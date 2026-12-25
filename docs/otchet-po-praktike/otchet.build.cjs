const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const CFG = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
const SKILL = path.join(CFG, 'gigatool', 'skills', 'word')
const JSZip = require(path.join(SKILL, 'vendor', 'jszip.bundle.cjs'))

const ROOT = path.resolve(__dirname, '..', '..')
const TEMPLATE = path.join(ROOT, '.dev', 'Шаблон_Отчет_об_учебной_практике_ПМ_01.docx')
const OUT = path.join(__dirname, 'Отчёт_по_учебной_практике.docx')
const IMG = path.join(__dirname, 'diagrams')
const SHOTS = path.join(__dirname, 'screenshots')

const FONT = 'Times New Roman'
const MONO = 'Times New Roman'
const TEXT_WIDTH_TWIPS = 9910
const TABLE_WIDTH_TWIPS = 9500

const TOC_PAGES = {
  s1: '10', s11: '10', s12: '10', s13: '11', s14: '12', s15: '13', s16: '14', s17: '15', s18: '16', s19: '18',
  s2: '22', s21: '22', s22: '23', s23: '23', s24: '25', s25: '26', s26: '28', s27: '28', s28: '29', s29: '30',
  s3: '32', app: '33',
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function runsXml(text, opts = {}) {
  const base = opts.rPr || '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/>'
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean)
  return parts.map((part) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      const inner = part.slice(2, -2)
      return `<w:r><w:rPr>${base.replace('<w:sz ', '<w:b/><w:sz ')}</w:rPr><w:t xml:space="preserve">${esc(inner)}</w:t></w:r>`
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      const inner = part.slice(1, -1)
      return `<w:r><w:rPr><w:rFonts w:ascii="${MONO}" w:hAnsi="${MONO}" w:cs="${MONO}"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">${esc(inner)}</w:t></w:r>`
    }
    return `<w:r><w:rPr>${base}</w:rPr><w:t xml:space="preserve">${esc(part)}</w:t></w:r>`
  }).join('')
}

const blocks = []

function p(text, o = {}) {
  const align = o.align || 'both'
  const firstLine = o.firstLine ?? 709
  const after = o.after ?? 0
  const before = o.before ?? 0
  const line = o.line ?? 360
  const sz = o.size ?? 24
  const rPr = `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="Times New Roman"/>${o.bold ? '<w:b/>' : ''}${o.italic ? '<w:i/>' : ''}<w:color w:val="000000"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`
  const pPr = []
  if (o.style) pPr.push(`<w:pStyle w:val="${o.style}"/>`)
  if (o.keepNext) pPr.push('<w:keepNext/>')
  if (o.keepLines) pPr.push('<w:keepLines/>')
  pPr.push(`<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`)
  if (firstLine) pPr.push(`<w:ind w:firstLine="${firstLine}"/>`)
  pPr.push(`<w:jc w:val="${align}"/>`)
  if (o.outline !== undefined) pPr.push(`<w:outlineLvl w:val="${o.outline}"/>`)
  pPr.push(`<w:rPr>${rPr}</w:rPr>`)
  blocks.push(`<w:p><w:pPr>${pPr.join('')}</w:pPr>${runsXml(text, { rPr })}</w:p>`)
}

function h1(text) {
  p(text, { style: 'Heading1', align: 'center', firstLine: 0, before: 0, after: 240, size: 28, bold: true, keepNext: true, outline: 0 })
}
function h2(text) {
  p(text, { style: 'Heading2', align: 'left', firstLine: 0, before: 200, after: 120, size: 24, bold: true, keepNext: true, outline: 1 })
}
function h3(text) {
  p(text, { style: 'Heading3', align: 'left', firstLine: 0, before: 160, after: 100, size: 24, bold: true, italic: true, keepNext: true, outline: 2 })
}
function pageBreak() {
  blocks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
}
function caption(text) {
  p(text, { align: 'center', firstLine: 0, before: 60, after: 180, line: 300, size: 24 })
}
function tableCaption(text) {
  p(text, { align: 'left', firstLine: 709, before: 120, after: 60, line: 360, size: 24, keepNext: true })
}

const images = []
function imageBlock(filePath, widthCm = 17.0) {
  const buf = fs.readFileSync(filePath)
  const w = buf.readUInt32BE(16)
  const h = buf.readUInt32BE(20)
  let width = widthCm
  let height = width * h / w
  if (height > 19.5) { height = 19.5; width = height * w / h }
  const cx = Math.round(width * 360000)
  const cy = Math.round(height * 360000)
  const id = images.length + 1
  const rId = `rIdReportImg${id}`
  const mediaName = `report-image-${String(id).padStart(2, '0')}.png`
  images.push({ id, rId, mediaName, filePath, buf })
  const drawing =
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${id}" name="Рисунок ${id}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(path.basename(filePath))}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  blocks.push(`<w:p><w:pPr><w:keepNext/><w:spacing w:before="80" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>${drawing}</w:p>`)
}
function figure(filePath, captionText, widthCm = 17.0) {
  imageBlock(filePath, widthCm)
  caption(captionText)
}

function table(rows, widths, o = {}) {
  const cellFont = o.fontSize || 19
  const total = widths.reduce((a, b) => a + b, 0)
  const grid = widths.map((w) => Math.round(TABLE_WIDTH_TWIPS * w / total))
  const tblPr =
    `<w:tblPr><w:tblW w:w="9500" w:type="dxa"/><w:tblInd w:w="0" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblBorders>` +
    ['top','left','bottom','right','insideH','insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('') +
    `</w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>`
  const tblGrid = `<w:tblGrid>${grid.map((g) => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>`
  const trs = rows.map((row, ri) => {
    const isHeader = ri === 0
    const cells = row.map((cell, ci) => {
      const paras = String(cell ?? '').split('\n').map((line) =>
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="${isHeader ? 'center' : (ci === 0 && o.firstColCenter ? 'center' : 'left')}"/>` +
        `<w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="Times New Roman"/>${isHeader ? '<w:b/>' : ''}<w:sz w:val="${cellFont}"/><w:szCs w:val="${cellFont}"/></w:rPr></w:pPr>` +
        `${runsXml(line, { rPr: `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="Times New Roman"/>${isHeader ? '<w:b/>' : ''}<w:sz w:val="${cellFont}"/><w:szCs w:val="${cellFont}"/>` })}</w:p>`
      ).join('')
      return `<w:tc><w:tcPr><w:tcW w:w="${grid[ci]}" w:type="dxa"/>${isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="DCE6F1"/>' : ''}<w:vAlign w:val="center"/></w:tcPr>${paras}</w:tc>`
    }).join('')
    return `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cells}</w:tr>`
  }).join('')
  blocks.push(`<w:tbl>${tblPr}${tblGrid}${trs}</w:tbl>`)
  p('', { firstLine: 0, after: 0, line: 120 })
}

// ===========================================================================
// СОДЕРЖАНИЕ
// ===========================================================================
function tocEntry(text, key, level = 1) {
  const page = TOC_PAGES[key] || '00'
  const indent = level === 2 ? '<w:ind w:left="420"/>' : ''
  const sz = level === 1 ? 24 : 22
  const bold = level === 1 ? '<w:b/>' : ''
  blocks.push(
    `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT_WIDTH_TWIPS}"/></w:tabs>` +
    `${indent}<w:spacing w:before="${level === 1 ? 40 : 0}" w:after="20" w:line="259" w:lineRule="auto"/><w:jc w:val="left"/>` +
    `<w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="Times New Roman"/>${bold}<w:sz w:val="${sz}"/></w:rPr></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="Times New Roman"/>${bold}<w:sz w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>` +
    `<w:r><w:tab/></w:r><w:r><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="Times New Roman"/>${bold}<w:sz w:val="${sz}"/></w:rPr><w:t>${page}</w:t></w:r></w:p>`
  )
}

p('СОДЕРЖАНИЕ', { align: 'center', firstLine: 0, before: 0, after: 240, size: 28, bold: true })
const TOC_ENTRIES = [
  ['ПЕРЕЧЕНЬ СОКРАЩЕНИЙ И ОБОЗНАЧЕНИЙ', '9', 1],
  ['1. Описание деятельности относительно задания практики', '10', 1],
  ['1.1 Назначение и цели разработки', '10', 2],
  ['1.2 Постановка задачи и анализ требований', '10', 2],
  ['1.3 Используемые технологии и инструменты', '11', 2],
  ['1.4 Архитектура приложения', '12', 2],
  ['1.5 Структура клиентской части', '14', 2],
  ['1.6 Структура серверной части и файловая маршрутизация', '15', 2],
  ['1.7 Взаимодействие файлов и модулей', '16', 2],
  ['1.8 Организация API и формат ответов', '17', 2],
  ['1.9 Проектирование базы данных', '19', 2],
  ['2. Результаты проделанной работы по каждой задаче', '23', 1],
  ['2.1 Регистрация, авторизация и сессии', '23', 2],
  ['2.2 Разграничение прав доступа', '24', 2],
  ['2.3 Валидация, обработка ошибок и безопасность', '24', 2],
  ['2.4 Каталог товаров', '26', 2],
  ['2.5 Корзина и оформление заказов', '27', 2],
  ['2.6 Административная панель', '29', 2],
  ['2.7 Тестирование приложения', '29', 2],
  ['2.8 Сборка, запуск и развёртывание', '31', 2],
  ['2.9 Направления дальнейшего развития', '31', 2],
  ['3. Самоанализ проделанной работы', '32', 1],
  ['СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', '33', 1],
  ['ПРИЛОЖЕНИЯ', '34', 1],
]
function tocFieldEntries() {
  const fieldInstr = ' TOC \\o "1-3" \\h \\z \\u '
  TOC_ENTRIES.forEach(([text, page, level], idx) => {
    const first = idx === 0
    const last = idx === TOC_ENTRIES.length - 1
    const indent = level === 2 ? '<w:ind w:left="420"/>' : ''
    const sz = level === 1 ? 24 : 22
    const bold = level === 1 ? '<w:b/>' : ''
    const rPr = `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${bold}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`
    const begin = first ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">' + fieldInstr + '</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''
    const end = last ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''
    const tocStyleId = level === 1 ? 'TOC1' : 'TOC2'
    blocks.push(
      `<w:p><w:pPr><w:pStyle w:val="${tocStyleId}"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT_WIDTH_TWIPS}"/></w:tabs>${indent}` +
      `<w:spacing w:before="${level === 1 ? 40 : 0}" w:after="20" w:line="360" w:lineRule="auto"/><w:jc w:val="left"/><w:rPr>${rPr}</w:rPr></w:pPr>` +
      begin +
      `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>` +
      `<w:r><w:tab/></w:r><w:r><w:rPr>${rPr}</w:rPr><w:t>${page}</w:t></w:r>` +
      end + `</w:p>`
    )
  })
}
tocFieldEntries()
pageBreak()
h1('ПЕРЕЧЕНЬ СОКРАЩЕНИЙ И ОБОЗНАЧЕНИЙ')
p('API (Application Programming Interface) — программный интерфейс взаимодействия клиента и сервера. AJAX (Asynchronous JavaScript and XML) — асинхронный обмен данными веб-страницы с сервером без полной перезагрузки. ER (Entity-Relationship) — модель «сущность — связь». UML (Unified Modeling Language) — унифицированный язык моделирования. SPA (Single Page Application) — одностраничное веб-приложение. MVC (Model-View-Controller) — архитектурный шаблон разделения модели, представления и контроллера. REST (Representational State Transfer) — стиль построения HTTP API. ORM (Object-Relational Mapping) — объектно-реляционное отображение. CSRF (Cross-Site Request Forgery) — межсайтовая подделка запроса. CORS (Cross-Origin Resource Sharing) — совместное использование ресурсов между источниками. CSP (Content Security Policy) — политика безопасности контента. IDOR (Insecure Direct Object Reference) — небезопасная прямая ссылка на объект. DTO (Data Transfer Object) — объект передачи данных. UUID (Universally Unique Identifier) — универсальный уникальный идентификатор. SQL (Structured Query Language) — язык запросов к реляционным базам данных. E2E (End-to-End) — сквозное тестирование.')

pageBreak()
h1('1. Описание деятельности относительно задания практики')
p('В рамках учебной практики по профессиональному модулю ПМ.01 «Разработка модулей программного обеспечения для компьютерных систем» было выполнено комплексное исследование и описание разработанного веб-приложения «Интернет-магазин компьютерной техники и комплектующих PC Store». Работа включала анализ исходного кода монорепозитория, архитектуры клиентской и серверной частей, схемы базы данных, механизмов авторизации и разграничения доступа, бизнес-сценариев каталога, корзины и заказов, а также проверку сборки, тестирования и развёртывания. Проект представляет собой трёхзвенную клиент-серверную систему: одностраничное приложение на Vue 3 взаимодействует с REST API на Express 5, который обращается к базе данных PostgreSQL через Prisma ORM.')

h2('1.1 Назначение и цели разработки')
p('Назначение веб-приложения — предоставить пользователю онлайн-витрину готовых компьютерных сборок и комплектующих с возможностью регистрации, подбора товаров, ведения серверной корзины, оформления и сопровождения заказа, а администратору — инструменты управления каталогом, пользователями, заказами и просмотра сводной статистики.')
p('Целями разработки являлись: реализация полного бизнес-цикла интернет-магазина без разрыва между витриной и хранением данных; обеспечение целостности остатков и истории заказов при конкурентных запросах; построение выразительного адаптивного интерфейса на Vue 3 и Tailwind CSS; применение единого контракта API с серверной валидацией и разграничением ролей; обеспечение воспроизводимого развёртывания через Docker Compose и Nginx; покрытие ключевых сценариев автоматическими тестами.')
p('Проект организован как pnpm-монорепозиторий с пакетами `@online-store/frontend` и `@online-store/backend`. Каталог `packages/` зарезервирован для общих модулей и на момент анализа пуст; инфраструктурные файлы вынесены в `infra/`, локальная и production-конфигурации контейнеров — в `compose.yaml` и `compose.prod.yaml`, сценарии сквозного тестирования — в `e2e/`.')

h2('1.2 Постановка задачи и анализ требований')
p('Функциональные требования охватывали шесть групп. Во-первых, учётные записи: регистрация по email и паролю, вход, выход, восстановление сессии после перезагрузки страницы и просмотр профиля. Во-вторых, каталог: отображение активных товаров с изображениями, категориями, ценой и остатком, серверная пагинация, поиск по названию и описанию, сортировка, фильтрация по категории, цене и наличию. В-третьих, корзина: хранение в базе данных, добавление товара, изменение количества, удаление позиции и очистка с проверкой остатков. В-четвёртых, заказы: оформление заказа из корзины, фиксация исторической цены и названия товара, история заказов, просмотр деталей и отмена заказа. В-пятых, административная панель: CRUD товаров с мягким удалением и восстановлением, управление ролями пользователей, смена статуса заказа по допустимым переходам и статистика. В-шестых, безопасность и качество: серверная валидация, защита сессий и CSRF, разграничение ролей, проверка владельца объекта, обработка ошибок единым форматом и автоматизированные тесты.')
p('Нефункциональные требования включали строгую типизацию TypeScript (`strict`, `noUncheckedIndexedAccess`), отсутствие хранения паролей в открытом виде, использование `Decimal` для денежных сумм, транзакционность операций с остатками, идемпотентность оформления заказа, устойчивость к SQL-инъекциям и массовому присвоению полей, а также воспроизводимый production-запуск без публикации базы данных наружу.')
p('Архитектурное решение ориентировано на расширяемость: клиентская часть отделена от серверного API, бизнес-правила вынесены в сервисы, а работа с PostgreSQL — в репозитории. Это позволяет развивать функциональность витрины и административной панели без переписывания смежных слоёв.')

h2('1.3 Используемые технологии и инструменты')
p('Технологический стек выбран с учётом требований к типизации, безопасности и воспроизводимости среды. Основные компоненты и их назначение приведены в таблице 1.')
pageBreak()
tableCaption('Таблица 1 – Используемые технологии и инструменты')
table([
  ['Компонент', 'Технология и версия', 'Назначение в проекте'],
  ['Язык и среда', 'TypeScript 6.0.3, Node.js >= 22.13 (Docker: 26.15), pnpm 12.29', 'Строгая типизация, нативные Package Imports `#/*`, единый lock-файл монорепозитория'],
  ['Клиент', 'Vue 3.5.47, Vue Router 5.7.1, Pinia 4.1.0, Vite 8.4.2', 'SPA, файловая маршрутизация `vue-router/vite`, реактивное состояние, сборка'],
  ['Стили и UI', 'Tailwind CSS 4.3.5, @tailwindcss/vite, lucide-vue-next, @fontsource', 'Оформление интерфейса, адаптивность, иконки и локальные шрифты без CDN'],
  ['HTTP-клиент', 'Axios 1.22', 'Единый `api-client` с CSRF, cookie и разбором envelope'],
  ['Сервер', 'Express 5.3, Zod 4.6.7, helmet 9, express-rate-limit 8.7.6', 'HTTP API, файловый роутер, валидация, заголовки безопасности, лимиты'],
  ['Доступ к БД', 'Prisma 7.10.1, @prisma/adapter-pg, pg 8.23', 'Схема, миграции, транзакции, типизированные запросы и raw SQL с блокировками'],
  ['База данных', 'PostgreSQL 18.7', 'Хранение 9 таблиц, CHECK/UNIQUE/FK-ограничения, NUMERIC(12,2)'],
  ['Аутентификация', 'Argon2id (argon2 0.45.2), express-session 1.19, connect-pg-simple 10', 'Хеширование паролей, серверные сессии в PostgreSQL, cookie HttpOnly'],
  ['Логирование', 'Pino 10, pino-http 11', 'JSON-логи с requestId, редактирование секретов'],
  ['Тестирование', 'Vitest 5.1.2, Supertest 7.3, Playwright 1.66', 'Модульные, интеграционные и E2E-проверки'],
  ['Инфраструктура', 'Docker, Docker Compose, Nginx 1.31', 'Multi-stage образы, one-shot миграции, SPA fallback и проксирование API'],
], [0.18, 0.34, 0.48])

h2('1.4 Архитектура приложения')
p('Приложение построено по трёхзвенной схеме. Клиентское звено — одностраничное приложение Vue 3, исполняемое в браузере. Серверное звено — Node.js-приложение Express 5 с файловой маршрутизацией endpoints, слоями сервисов и репозиториев. Звено хранения — PostgreSQL 18, доступ к которому выполняется через Prisma Client с адаптером `@prisma/adapter-pg`. В production перед сервером располагается Nginx: он раздаёт статическую сборку Vite, выполняет SPA fallback и проксирует запросы `/api/` на контейнер `backend:3001`; в режиме разработки ту же роль проксирования выполняет Vite dev-server.')
p('Архитектурная схема приведена на рисунке 1. Направление вызовов внутри серверной части строго соответствует правилу «api → services → repositories → Prisma/PostgreSQL»: endpoint-файл извлекает проверенные данные запроса, вызывает сервис и формирует HTTP-ответ; бизнес-правила и транзакции сосредоточены в сервисах; прямой доступ к Prisma и SQL находится только в репозиториях. Модели и Zod-схемы не зависят от Express и Prisma, а сквозные функции (авторизация, роли, CSRF, ошибки, лимиты) вынесены в middleware.')
p('Фактическая архитектура соответствует классическому разделению MVC в адаптированном для SPA виде: представление (View) реализуют Vue-компоненты и страницы `pages/**`; контроллеры (Controller) — файлы endpoints в `api/v1/**`, принимающие проверенные запросы и вызывающие сервисы; модель (Model) — доменные типы, Zod-схемы, сервисы и репозитории, инкапсулирующие правила и доступ к данным. Серверный шаблонизатор не используется, поскольку интерфейс является одностраничным приложением; такая организация сохраняет преимущества MVC и соответствует требованию к архитектурной организации проекта.')
figure(path.join(IMG, 'architecture.png'), 'Рисунок 1 – Архитектурная схема веб-приложения', 17.0)
p('Сквозной поток запроса проходит через фиксированный конвейер middleware: helmet, генерация `requestId`, логирование Pino, проверка CORS, контроль `Content-Type`, ограничение размера JSON-тела, rate limiting, запрет кэнширования API, серверные сессии, проверка таймаутов, CSRF-защита, затем файловый роутер и единый обработчик ошибок. Такая организация исключает дублирование проверок в отдельных контроллерах и гарантирует одинаковое поведение всех endpoints.')

h2('1.5 Структура клиентской части')
p('Клиентская часть находится в `apps/frontend/src`. Маршруты формируются автоматически плагином `vue-router/vite` по файлам каталога `pages/`: `index.vue` соответствует `/`, `products/index.vue` — `/products`, `products/[id].vue` — `/products/:id`, далее следуют `cart`, `checkout`, `orders`, `orders/[id]`, `account`, `auth/login`, `auth/register`, `admin/*`, страница `403.vue` и catch-all `[...path].vue`. Ручной массив маршрутов не используется; сгенерированные типы сохраняются в `typed-router.d.ts`.')
p('Глобальные guards в `router/guards.ts` перед каждым переходом ожидают инициализацию состояния авторизации (`useAuthStore().ensureInitialized()`). Маршруты с префиксами `/cart`, `/checkout`, `/orders`, `/account` требуют входа; маршруты `/admin` и `/admin/*` дополнительно требуют роль `ADMIN`, иначе пользователь получает страницу `/403`. Для уже авторизованного пользователя страницы `/auth/*` перенаправляют на сохранённый внутренний адрес; функция `safeRedirect` отклоняет внешние и protocol-relative адреса, исключая открытый редирект.')
p('Состояние приложения разделено между Pinia-хранилищами: `auth` восстанавливает сессию через `GET /auth/me` и инкапсулирует вход, регистрацию и выход; `cart` хранит серверную корзину и выстраивает мутации в последовательную очередь; `catalog` хранит параметры поиска, фильтры, сортировку, страницу и результаты; `admin-products` управляет списком товаров администратора и оптимистично обновляет его после операций; `health` и соответствующий сервис подготовлены для проверки состояния API, но в интерфейсе не используются.')
p('Сетевой слой централизован в `lib/api-client.ts`: создаётся единственный экземпляр Axios с `baseURL: "/api/v1"`, `withCredentials: true`, таймаутом 10 секунд и автоматической передачей CSRF-токена из cookie `csrf_token` в заголовок `X-CSRF-Token`. Response interceptor проверяет наличие полей envelope (`success`, `data`, `error`, `meta`) и преобразует любую ошибку в `ApiClientError` с полями `status`, `code`, `requestId`, `details`, `isCanceled`, `isNetworkError`. Сервисы `services/*.service.ts` выполняют типизированные вызовы, а компоненты и страницы не создают собственных Axios-инстансов. Обмен данными выполняется AJAX-запросами (Axios/XHR) в формате JSON: регистрация и вход, получение каталога, операции корзины, оформление заказа, работа административной панели и статистика — существенно больше трёх операций. Интерфейс построен на собственных компонентах (`CatalogView`, `ProductCard`, `ProductImage`, `ProductForm`, `CartLineItem`, `UiPagination`, `UiAlert` и других) и Tailwind CSS 4 с палитрой и шрифтами Onest, Unbounded и IBM Plex Mono.')

h2('1.6 Структура серверной части и файловая маршрутизация')
p('Серверная часть расположена в `apps/backend/src`. Точка входа `server.ts` вызывает асинхронную функцию `createApp()`, запускает `app.listen(env.PORT, env.HOST)` и реализует корректное завершение по `SIGINT`/`SIGTERM`: закрывает HTTP-сервер, отключает Prisma и пул `pg` с таймаутом принудительного выхода 10 секунд. Обработчики `unhandledRejection` и `uncaughtException` логируют ошибку через `serializeError` и завершают процесс.')
p('Конфигурация окружения проверяется Zod-схемой в `config/env.ts`: обязательны `DATABASE_URL` и `SESSION_SECRET` длиной не менее 32 символов, задаются TTL сессии, idle/absolute-таймауты, `COOKIE_SECURE`, `CORS_ORIGIN`, `TRUST_PROXY`, параметры rate limiting и `BODY_LIMIT`. В production дополнительно запрещаются placeholder-секреты, низкоэнтропийный секрет и некорректное сочетание префикса `__Host-` с `COOKIE_SECURE=false`; при нарушении приложение завершается до старта, а не работает с небезопасной конфигурацией.')
p('Маршрутизация реализована файловым роутером `routes/file-router.ts`, который рекурсивно обходит каталог `api` (`src/api` в dev, `dist/api` в prod). Файл `api/v1/products/index.ts` превращается в `/api/v1/products`, файл `api/v1/products/[id].ts` — в `/api/v1/products/:id`; имена `_*`, `*.test.ts`, `*.spec.ts`, `*.d.ts` игнорируются. Endpoint-модуль может экспортировать только HTTP-методы (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `HEAD`), `middleware` и `validation`. Для каждого экспортированного метода обязательно объявляются Zod-схемы body/query/params/headers (допустим пустой объект `{}`), причём middleware маршрута применяется раньше валидации, чтобы неавторизованный запрос получал 401/403, а не 422. Роутер проверяет некорректные сегменты, path traversal через symlink, дубликаты и конфликты `foo.ts`/`foo/index.ts`, сортирует статические маршруты раньше динамических и добавляет fallback 405 с заголовком `Allow`.')
p('Бизнес-логика разделена на сервисы: `auth.service.ts` (регистрация, аутентификация, Argon2id, перехеширование), `product.service.ts` и `catalog.service.ts` (витрина и категории), `cart.service.ts` (корзина и лимиты), `order.service.ts` (транзакционное оформление, идемпотентность, отмена), `admin.service.ts` (пользователи, товары, заказы, статистика и аудит), `health.service.ts` (реальная проверка `SELECT 1`). Репозитории `repositories/*.repository.ts` содержат Prisma-запросы и raw SQL с параметризацией; в частности, для каталога используется `ILIKE`-поиск с параметрами, а для заказов — блокировки `FOR UPDATE` и условные `updateMany`.')

h2('1.7 Взаимодействие файлов и модулей')
p('На рисунке 2 показана схема фактических связей между файлами и модулями проекта. Клиентская цепочка начинается в `index.html` и `main.ts`, где создаётся Pinia и запускается восстановление сессии; `App.vue` подключает маршрутизатор и загружает корзину при авторизации. Страницы и компоненты обращаются к Pinia-хранилищам, те — к сервисам, а сервисы — к единому `api-client`. Запросы `/api/v1` через Vite proxy или Nginx попадают в `server.ts` и `app.ts`, проходят middleware, файловый роутер и конкретный endpoint, который вызывает сервис и репозиторий. Конфигурационные модули, генератор Prisma, миграции, seed и CLI-скрипт создания администратора показаны отдельными блоками.')
figure(path.join(IMG, 'modules.png'), 'Рисунок 2 – Схема взаимодействия файлов и модулей проекта', 17.0)

h2('1.8 Организация API и формат ответов')
p('Все endpoints расположены под префиксом `/api/v1`. Ответы формируются только через функции `sendSuccess`, `sendCreated`, `sendPaginated` и `sendError` из `lib/http.ts`. Фактический конверт включает не только `data` и `error`, но и служебные поля: успешный ответ имеет вид `{ success: true, data: ..., error: null, meta: { requestId, timestamp, pagination } }`, ошибочный — `{ success: false, data: null, error: { code, message, details }, meta: ... }`. Для пагинируемых коллекций `meta.pagination` содержит `page`, `limit`, `total`, `totalPages`, `hasNextPage` и `hasPreviousPage`. Такой формат позволяет клиенту централизованно разбирать ответы и показывать пользователю идентификатор запроса при сбое.')
p('Основные методы API сгруппированы в таблице 2. Дополнительно существуют `GET /api/v1/profile`, дублирующий `GET /api/v1/auth/me`, и административные методы чтения одного заказа и товара (`GET /admin/orders/:id`, `GET /admin/products/:id`). Анонимный доступ к защищённым методам возвращает 401 `UNAUTHENTICATED`, пользователь без роли `ADMIN` на административных маршрутах получает 403 `FORBIDDEN`. Для существующего пути с неподдерживаемым методом возвращается 405 `METHOD_NOT_ALLOWED` с заголовком `Allow`, для неизвестного пути — 404 `NOT_FOUND`.')
tableCaption('Таблица 2 – Основные методы API v1')
table([
  ['Метод', 'Путь', 'Доступ', 'Назначение'],
  ['GET', '/api/v1/health', 'публичный', 'Проверка доступности PostgreSQL (`SELECT 1`), 200 или 503'],
  ['GET', '/api/v1/auth/csrf', 'публичный', 'Выдача/переиспользование подписанного CSRF-токена'],
  ['POST', '/api/v1/auth/register', 'публичный + rate limit', 'Регистрация пользователя, Argon2id-хеш пароля'],
  ['POST', '/api/v1/auth/login', 'публичный + rate limit', 'Вход, регенерация сессии, защита от перебора'],
  ['POST', '/api/v1/auth/logout', 'CSRF', 'Уничтожение сессии и очистка cookie'],
  ['GET', '/api/v1/auth/me', 'USER/ADMIN', 'Текущий пользователь из серверной сессии'],
  ['GET', '/api/v1/products', 'публичный', 'Витрина: пагинация, поиск, сортировка, фильтры'],
  ['GET', '/api/v1/products/:id', 'публичный', 'Активный товар или 404'],
  ['GET', '/api/v1/categories', 'публичный', 'Категории с количеством активных товаров'],
  ['GET, DELETE', '/api/v1/cart', 'USER/ADMIN', 'Получение или очистка корзины'],
  ['POST, PATCH, DELETE', '/api/v1/cart/items, /cart/items/:id', 'USER/ADMIN', 'Добавление, изменение количества, удаление позиции'],
  ['GET, POST', '/api/v1/orders', 'USER/ADMIN', 'История и оформление заказа (требуется `Idempotency-Key`)'],
  ['GET', '/api/v1/orders/:id', 'владелец', 'Детали заказа; чужой заказ скрывается как 404'],
  ['POST', '/api/v1/orders/:id/cancel', 'владелец', 'Отмена заказа в статусе PENDING/PAID с возвратом остатков'],
  ['GET', '/api/v1/admin/stats', 'ADMIN', 'Сводная статистика и распределение заказов по статусам'],
  ['GET, POST', '/api/v1/admin/products', 'ADMIN', 'Список всех товаров и создание товара'],
  ['GET, PATCH, DELETE', '/api/v1/admin/products/:id', 'ADMIN', 'Просмотр, изменение, мягкое удаление/скрытие товара'],
  ['GET', '/api/v1/admin/users', 'ADMIN', 'Список пользователей с пагинацией'],
  ['PATCH', '/api/v1/admin/users/:id/role', 'ADMIN', 'Смена роли USER/ADMIN с отзывом сессий'],
  ['GET, PATCH', '/api/v1/admin/orders, /admin/orders/:id/status', 'ADMIN', 'Список заказов и смена статуса по допустимым переходам'],
], [0.17, 0.28, 0.17, 0.38])

h2('1.9 Проектирование базы данных')
p('Физическая модель базы данных `online_store` состоит из девяти таблиц: `users`, `products`, `orders`, `order_items`, `cart`, `idempotency_keys`, `audit_logs`, `session` и `rate_limits`. ER-диаграмма с полями, типами, первичными и внешними ключами, уникальными ограничениями и кардинальностью связей приведена на рисунке 3. Назначение таблиц и ключевые ограничения обобщены в таблице 3.')
figure(path.join(IMG, 'er-diagram.png'), 'Рисунок 3 – ER-диаграмма базы данных', 17.0)
pageBreak()
tableCaption('Таблица 3 – Назначение таблиц и ограничения целостности')
table([
  ['Таблица', 'Назначение', 'Ключи и ограничения'],
  ['users', 'Учётные записи: email, Argon2id-хеш, роль, флаг блокировки', 'PK id; UQ email; роль USER/ADMIN; INDEX role'],
  ['products', 'Каталог: название, описание, цена, остаток, категория, бренд, характеристики JSONB', 'PK id; CHECK price ≥ 0, stock ≥ 0; CHECK category ∈ 11 значений; индексы (is_active, name), (category, is_active)'],
  ['orders', 'Заказ: владелец, итоговая сумма-снимок, статус', 'PK id; FK user_id → users RESTRICT; CHECK total_amount ≥ 0; INDEX (user_id, created_at), status'],
  ['order_items', 'Позиция заказа: количество, цена и название на момент покупки', 'PK id; FK order_id → orders CASCADE; FK product_id → products RESTRICT; UQ (order_id, product_id); CHECK quantity > 0, price ≥ 0'],
  ['cart', 'Серверная корзина пользователя', 'PK id; FK user_id → users CASCADE; FK product_id → products CASCADE; UQ (user_id, product_id); CHECK 1 ≤ quantity ≤ 99'],
  ['idempotency_keys', 'Ключ и хеш содержимого корзины для повторного оформления', 'PK id; FK user_id → users CASCADE; FK order_id → orders CASCADE; UQ (user_id, key); UQ order_id'],
  ['audit_logs', 'Журнал административных действий и отмен заказов', 'PK id; FK actor_id → users SET NULL; INDEX (entity, entity_id), created_at'],
  ['session', 'Серверные сессии connect-pg-simple', 'PK sid; INDEX expire; DDL совпадает с форматом библиотеки'],
  ['rate_limits', 'Атомарные счётчики rate limiting и задержек входа', 'PK key; INDEX reset_at; общий для нескольких экземпляров backend'],
], [0.16, 0.36, 0.48])
p('Денежные значения хранятся в `DECIMAL(12,2)` и обрабатываются через `Prisma.Decimal`, что исключает ошибки двоичной арифметики. Временные метки имеют тип `timestamptz(3)`. История заказов не зависит от текущего каталога: в `order_items` сохраняются `price` и `product_name_snapshot`, а товары и пользователи с заказами не удаляются физически благодаря `ON DELETE RESTRICT`; товар скрывается мягким удалением (`is_active = false`).')
p('Схема развивалась семью миграциями Prisma: начальная миграция создала перечисления и основные таблицы с CHECK-ограничениями; затем добавлены `rate_limits`, флаг `is_blocked`, таблицы `idempotency_keys` и `audit_logs` (с безопасным заполнением `product_name_snapshot` для существующих строк), поля категории, бренда, слогана, характеристик и признака избранного, data-миграция путей изображений `.jpg` → `.webp` и итоговые ограничения `quantity ≤ 99` и допустимого списка категорий. Seed-скрипт идемпотентно создаёт 49 демонстрационных товаров с фиксированными UUID и не перезаписывает их цены и признак активности при повторном запуске. Пароли в seed не зашиты: администратор создаётся отдельной командой `admin:create` через переменные окружения с Argon2id-хешированием и записью в `audit_logs`.')

// ===========================================================================
// 2. Результаты проделанной работы
// ===========================================================================
pageBreak()
h1('2. Результаты проделанной работы по каждой задаче')
p('Раздел фиксирует фактическое состояние реализованных модулей, подтверждённое исходным кодом, запуском приложения и выполненными проверками. Для каждого блока указаны конкретные файлы, механизмы взаимодействия и ограничения реализации.')

h2('2.1 Регистрация, авторизация и сессии')
p('Регистрация выполняется через `POST /api/v1/auth/register`: входные данные проверяются строгой Zod-схемой `registerSchema` (email нормализуется к нижнему регистру, пароль имеет длину 12–128 символов и отклоняется, если входит в список распространённых или состоит из одного повторяющегося символа). Сервис `auth.service.ts` проверяет уникальность email, вычисляет хеш Argon2id с параметрами `memoryCost = 19456`, `timeCost = 2`, `parallelism = 1` и создаёт пользователя через репозиторий. Нарушение уникальности по email (в том числе при гонке) преобразуется в 409 `CONFLICT`, а `passwordHash` никогда не включается в публичный DTO `PublicUser`.')
p('Вход через `POST /api/v1/auth/login` сначала вызывает `GET /api/v1/auth/csrf` на клиенте для получения подписанного токена. При аутентификации для несуществующего email выполняется проверка против «пустого» хеша, чтобы время ответа не выдавало наличие аккаунта, а неверный пароль и заблокированный пользователь возвращают одинаковый ответ 401 «Неверный email или пароль». После успешной проверки вызывается регенерация сессии (`req.session.regenerate`) для защиты от фиксации сессии, в сессию записываются `userId`, `role`, `createdAt` и `lastSeenAt`, а cookie обновляется. При необходимости устаревший хеш пароля обновляется (`argon2.needsRehash`), ошибка записи при этом не прерывает вход.')
p('Сессии хранятся в таблице `session` через `connect-pg-simple`, а не в памяти процесса. Используется отдельный пул `pg`; cookie имеет атрибуты `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` при `COOKIE_SECURE=true`; при HTTPS имя cookie получает префикс `__Host-`. Middleware `session-timeout.ts` контролирует одновременно простой (по умолчанию 30 минут) и абсолютный срок (12 часов), а `requireAuth` при каждом запросе загружает пользователя из базы, проверяет отсутствие блокировки и актуальность роли. Выход `POST /api/v1/auth/logout` уничтожает сессию и очищает cookie. Клиентское хранилище `auth` восстанавливает состояние после перезагрузки через `GET /auth/me`, дедуплицирует параллельные вызовы `ensureInitialized` и при выходе сбрасывает локальную корзину, даже если серверный запрос завершился ошибкой.')
p('Кроме того, реализована защита от перебора: `lib/login-throttle.ts` хранит счётчик неудачных попыток по хешу email в таблице `rate_limits` и перед ответом на неудачу добавляет задержку до 1,2 секунды, не блокируя аккаунт и не раскрывая его статус. Общий лимитер Express ограничивает маршруты входа и регистрации 10 запросами за 15 минут с ключом по IP. Интерфейс регистрации и входа показан на рисунках 8 и 9 приложения.')

h2('2.2 Разграничение прав доступа')
p('Модель доступа основана на двух ролях `USER` и `ADMIN` и сочетает проверки на клиенте и на сервере. На клиенте guards в `router/guards.ts` блокируют просмотр корзины, оформления, истории, профиля и административных разделов для гостя, перенаправляя его на вход с параметром `redirect`; для авторизованного пользователя без роли администратора административный маршрут возвращает страницу 403 (`pages/403.vue`, рисунок 14). Проверка на клиенте рассматривается только как элемент навигации: сервер повторно проверяет сессию и роль на каждом запросе.')
p('На сервере `requireAuth` обеспечивает аутентификацию, а `requireRole("ADMIN")` применяется ко всем административным endpoints. Роль берётся не из cookie или тела запроса, а из записи пользователя в базе, загруженной middleware. Для объектных ресурсов реализована защита от IDOR/BOLA: корзина и заказы всегда выбираются с условием `userId` из сессии, поэтому чужой заказ или позиция корзины возвращает 404, а административный маршрут изменения статуса чужого заказа для обычного пользователя — 403. Тело и query не содержат поля владельца, которые могли бы переопределить сессию; строгие Zod-схемы отклоняют лишние поля вроде `userId`, `price`, `totalAmount`, `status`.')
p('Администратор не может изменить собственную роль (409 `CONFLICT`) и лишить систему последнего администратора (проверка `countAdmins() <= 1`). При изменении роли другого пользователя транзакция обновляет запись, удаляет все его серверные сессии (`DELETE FROM session WHERE sess->>\'userId\' = ...`) и записывает событие `user.role_changed` в `audit_logs`; тем самым смена прав вступает в силу немедленно. Поле `users.is_blocked` учитывается при входе и в `requireAuth`.')

h2('2.3 Валидация, обработка ошибок и безопасность')
p('Валидация входа является обязательной частью контракта файлового роутера: каждый endpoint объявляет схемы для используемых источников, а `middleware/validate.ts` сохраняет результат разбора в `req.validated`; API-слой не читает сырые `req.body`, `req.query` и `req.params`. Схемы построены на `z.strictObject` и задают строгие границы: пагинация каталога (`limit` 1–100, `offset` до 9 999 999), денежные суммы в формате до 10 цифр и двух знаков, количество в корзине 1–99, UUID в параметрах, допустимые статусы и категории, `imageUrl` только в виде `http(s)://` или корне-относительного пути, `Idempotency-Key` длиной 8–128 символов. Проверка `minPrice ≤ maxPrice` выполняется сравнением в копейках без перевода в число с плавающей точкой.')
p('Ошибки нормализуются в `lib/errors.ts` и едином `error-handler.ts`: ZodError превращается в 422 `VALIDATION_ERROR` с деталями по полям, ошибки JSON и лимита тела — в 400 `INVALID_JSON` и 413 `PAYLOAD_TOO_LARGE`, неподдерживаемый `Content-Type` — в 415, ошибки Prisma `P2002`/`P2003` — в 409, `P2025` — в 404, недоступность базы — в 503, неизвестные исключения — в 500 `INTERNAL_SERVER_ERROR`. Клиенту не отдаются SQL-текст, stack trace, строка подключения и внутренние детали; `serializeError` дополнительно маскирует секреты в логах и не сериализует `cause`.')
p('Механизмы защиты сведены в таблице 4. Важно отметить, что CSP отключена в Helmet и задаётся в Nginx (`infra/nginx/nginx.conf` и `snippets/security-headers.conf`), а HSTS включается только при `COOKIE_SECURE=true`. TLS по умолчанию не настроен: HTTPS-блок в конфигурации Nginx закомментирован, что зафиксировано в README и учитывается при развёртывании.')
pageBreak()
tableCaption('Таблица 4 – Реализованные механизмы безопасности')
table([
  ['Механизм', 'Реализация'],
  ['Хеширование паролей', 'Argon2id (`argon2`), параметры 19456 KiB / t=2 / p=1, перехеширование при входе; пароль не возвращается и не логируется'],
  ['Сессии', 'express-session + PostgreSQL-store, HttpOnly/SameSite=Lax cookie, rolling TTL, idle 30 мин / absolute 12 ч, регенерация SID при входе'],
  ['CSRF', 'HMAC-SHA256-подписанный токен `csrf_token` + заголовок `X-CSRF-Token`, проверка `Sec-Fetch-Site` и `Origin` на изменяющих методах'],
  ['Авторизация', 'requireAuth на каждом защищённом запросе, requireRole("ADMIN"), проверка владельца заказа/корзины, отзыв сессий при смене роли'],
  ['Валидация', 'Zod strict-схемы для body/query/params/headers, запрет mass assignment, проверка типов и границ значений'],
  ['Ограничения загрузки', 'JSON body limit 100kb (Nginx для API 1m), обязательный application/json для методов с телом, rate limit 300/60 с и 10/15 мин для входа'],
  ['Заголовки и кэш', 'Helmet: X-Powered-By отключён, nosniff и др.; `Cache-Control: no-store` для /api; CSP и X-Frame-Options в Nginx; HSTS при HTTPS'],
  ['Логирование', 'Pino с requestId, редактирование Authorization/Cookie/паролей/токенов/DATABASE_URL, логирование URL без query'],
  ['Конфигурация', 'Zod-валидация env, fail-fast в production при placeholder-секрете, слабой энтропии или __Host- без Secure'],
  ['Целостность данных', 'Prisma/параметризованный SQL, CHECK/UNIQUE/FK, транзакции, FOR UPDATE, условное списание остатка, Decimal для денег'],
], [0.26, 0.74])

h2('2.4 Каталог товаров')
p('Серверный каталог реализован в `product.service.ts` и `product.repository.ts`. Запрос `GET /api/v1/products` фильтрует только активные товары (`is_active = true`), поддерживает поиск `q` по названию и описанию через параметризованный `ILIKE`, фильтры по категории, бренду, диапазону цен и наличию, сортировки `newest`, `price_asc`, `price_desc`, `name`, а также пагинацию с ограничением `limit` до 100. Страница и общее количество возвращаются согласованно, категории формируются через `groupBy` по активным товарам и содержат рассчитанное количество; категория `OTHER` скрыта из списка категорий. Карточка товара `GET /products/:id` возвращает 404 и для несуществующего, и для скрытого товара, поэтому мягко удалённые позиции не попадают на витрину.')
p('Главная страница формируется из данных API: загружаются товары и категории, выбираются готовые сборки (`PREBUILT`) с приоритетом избранной, остальные комплектующие выводятся отдельной секцией, а категории — плитками с количеством товаров. Каталог `/products` использует `CatalogView` и Pinia-хранилище `catalog`: поддерживаются поиск, выбор категории, сортировка, диапазон цен, чекбокс «только в наличии», пагинация по 12 карточек, сброс фильтров и синхронизация состояния с query-параметрами URL, что позволяет сохранять ссылку на отфильтрованную выборку и возвращаться к ней из карточки товара. При смене фильтров offset сбрасывается, при устаревшем ответе или отменённом `AbortController` результат игнорируется. Внешний вид витрины показан на рисунках 5 и 6 приложения.')
p('Страница товара отображает изображение с адаптивным `srcset` (если файл лежит в `/products/*.webp`, подставляется вариант `-400.webp`), название, бренд, слоган, описание, характеристики из JSONB (`specs`), цену в формате с рублём, остаток и блок похожих товаров. Количество ограничено минимумом из остатка и 99; для гостя кнопка «В корзину» перенаправляет на вход с сохранением текущего адреса, для авторизованного пользователя вызывает `cart.add`. Состояния загрузки, ошибок и пустой выдачи сопровождаются отдельными компонентами `UiAlert` и `UiEmpty`. Внешний вид карточки показан на рисунке 7.')
p('Веб-приложение имеет адаптивную мобильную версию интерфейса: при ширине экрана до 1024 px перестраивается навигация, карточки каталога, фильтры и карточка товара, используются увеличенные области нажатия и мобильное меню. Мобильная версия показывает те же данные API и поддерживает основные сценарии покупателя; её внешний вид приведён на рисунках 20–22 приложения.')

h2('2.5 Корзина и оформление заказов')
p('Корзина хранится на сервере в таблице `cart`. Все операции (`GET /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:id`, `DELETE /cart`) требуют авторизации и выполняются в транзакции с блокировкой строки пользователя (`SELECT ... FOR UPDATE`), обеспечивая единый порядок блокировок с оформлением заказа. Сервис проверяет, что товар существует и активен, что число позиций не превышает 50, количество не превышает 99 и остаток; итоговые суммы считаются в `Prisma.Decimal`. Уникальное ограничение `(user_id, product_id)` гарантирует одну строку на товар. На клиенте Pinia-хранилище `cart` выстраивает мутации в последовательную очередь, применяет ответы сервера целиком, защищается от устаревших параллельных загрузок и показывает состояния ожидания для отдельных позиций.')
p('Оформление заказа `POST /api/v1/orders` требует заголовок `Idempotency-Key`, который формируется на странице checkout один раз через `crypto.randomUUID()` и повторно используется при повторе запроса. Сервис `order.service.ts` выполняет сценарий в одной транзакции: блокирует пользователя, читает корзину и вычисляет SHA-256-отпечаток её состава; при наличии сохранённого ключа возвращает ранее созданный заказ (200), а при несовпадении отпечатка — 409 `IDEMPOTENCY_CONFLICT`; проверяет непустоту корзины; блокирует товары одним запросом `ORDER BY id FOR UPDATE`; проверяет активность и остатки; рассчитывает сумму в Decimal; создаёт заказ и позиции с `product_name_snapshot` и ценой-снимком; условным `updateMany` списывает остаток (`WHERE stock >= quantity`); очищает корзину и сохраняет ключ идемпотентности. Нарушение любого условия приводит к откату транзакции, поэтому остаток и корзина остаются согласованными даже при конкурентных запросах. Последовательность шагов показана на рисунке 4.')
figure(path.join(IMG, 'order-sequence.png'), 'Рисунок 4 – UML-диаграмма последовательности оформления заказа', 17.0)
p('История заказов `GET /orders` возвращает страницы по 10 записей с датой, статусом, количеством позиций и суммой; детали `GET /orders/:id` доступны только владельцу. Отмена `POST /orders/:id/cancel` разрешена для статусов `PENDING` и `PAID`, выполняется условным `updateMany` по текущему статусу, однократно возвращает остатки и пишет запись в `audit_logs`; повторная отмена идемпотентно возвращает уже отменённый заказ без повторного увеличения остатка. Допустимые переходы статусов заданы в `models/order-status.ts`: `PENDING → PAID | CANCELLED`, `PAID → SHIPPED | CANCELLED`, `SHIPPED → DELIVERED`.')
p('На страницах корзины и оформления заказа показаны состав, количество, цена и итог (рисунки 10 и 11). Форма checkout не содержит выбора способа доставки и оплаты: в интерфейсе явно указано, что доставка и оплата согласуются после подтверждения заказа, а фиксируется состав и стоимость. После успешного оформления клиент сбрасывает корзину и переходит на страницу созданного заказа (рисунок 12); история заказов доступна в разделе «Мои заказы» (рисунок 13).')

h2('2.6 Административная панель')
p('Административная панель доступна по адресу `/admin` только пользователям с ролью `ADMIN`. Дашборд (`pages/admin/index.vue`) запрашивает `GET /admin/stats` и отображает количество пользователей, активных товаров, заказов, сумму выручки по статусам `PAID`, `SHIPPED`, `DELIVERED` и распределение заказов по всем пяти статусам (рисунок 15). Сервис статистики выполняет запросы в транзакции, чтобы показатели относились к одному снимку данных.')
p('Раздел товаров (`/admin/products`) выводит все позиции, включая скрытые, с фильтром по статусу, пагинацией по 20 записей, кнопками изменения, мягкого удаления и восстановления. Форма `ProductForm`, общая для создания и редактирования, содержит название, категорию, слоган, описание, бренд, ссылку на изображение, цену, остаток, признаки активности и избранности; валидация на клиенте сочетается с серверной Zod-валидацией. Изображение задаётся строкой `imageUrl` (путь в `/products/...` или внешний http(s)-адрес). Список товаров и форма создания показаны на рисунках 16 и 17.')
p('Раздел пользователей (`/admin/users`, рисунок 18) отображает email, дату создания и роль, позволяет выбрать роль `USER` или `ADMIN` и применить изменение; управление собственной ролью заблокировано. Раздел заказов (`/admin/orders`, рисунок 19) показывает заказы с фильтром по статусу и позволяет перевести заказ только в допустимый следующий статус; для отмены требуется подтверждение. В `audit_logs` записываются смена ролей пользователей, смена статусов заказов и отмена заказов (запись статуса содержит предыдущий и новый статус), а также служебные события создания администратора.')

h2('2.7 Тестирование приложения')
p('Проверки разделены на три уровня. Модульные и интеграционные тесты backend выполняются в Vitest с Supertest и реальной тестовой PostgreSQL; тестовая база защищена проверкой имени и хоста, допускается только база с суффиксом `_test` или `_e2e`. Тесты frontend запускаются в среде Node и проверяют Axios-контракт, guards, маршруты, Pinia-хранилища и денежные функции. Сквозные сценарии Playwright поднимают backend и Vite на отдельной базе `online_store_e2e` и проходят через реальный браузер.')
p('Фактический запуск 22 декабря 2026 года дал следующие результаты: backend — 28 тестовых файлов, 617 тестов, все успешно; frontend — 13 файлов, 87 тестов, все успешно. Наборы тестов и проверяемые области приведены в таблице 5. E2E-набор включает сценарий покупки (регистрация, каталог, корзина, заказ, история, сохранение сессии), сценарий администратора (статистика, создание и редактирование товара, смена роли и статуса), проверку недоступности чужого заказа и конкурентного оформления последней единицы товара.')
tableCaption('Таблица 5 – Автоматизированные проверки проекта')
table([
  ['Уровень / файлы', 'Количество', 'Что проверяется'],
  ['Backend: интеграционные и security-тесты (`api-routes`, `cart-orders`, `admin-security`, `security-*`, `csrf`, `rate-limit`, `error-handler`, `prisma-errors`)', '28 файлов, 617 тестов (успешно)', 'HTTP-контракт, сессии и CSRF, роли и IDOR, транзакции заказов, идемпотентность, конкурентная продажа, отмена, лимиты, ошибки Prisma'],
  ['Backend: схемы и маршрутизация (`validation-*`, `file-router`, `integrity-migrations`, `health`, `logging`, `seed`)', 'входит в 617', 'Границы Zod-схем, покрытие всех маршрутов валидацией, файловый роутер, CHECK-ограничения, healthcheck, редактирование логов, идемпотентность seed'],
  ['Frontend: модульные (`lib/*`, `router/*`, `services/*`, `stores/*`)', '13 файлов, 87 тестов (успешно)', 'Конфигурация Axios и разбор envelope, guards и маршруты, auth/cart/catalog/admin-products, деньги, пагинация, idempotency-key'],
  ['E2E: Playwright (`purchase`, `admin`, `access`)', '4 сценария', 'Полный путь покупателя, работа администратора, BOLA/чужой заказ, гонка за последнюю единицу товара'],
], [0.32, 0.20, 0.48])
p('Кроме автоматических тестов, проверены сборка `pnpm build`, запуск в режиме разработки и production-стек в Docker Compose: доступность интерфейса и `/api/v1/health`, SPA fallback в Nginx, реальные скриншоты страниц, приведённые в приложении. Визуальная проверка отчёта выполнялась рендером DOCX в изображения страниц с контролем ширины изображений, разрывов таблиц и пустых страниц.')

h2('2.8 Сборка, запуск и развёртывание')
p('Локальный запуск описан в корневом `README.md`: создаётся `.env` по примеру, поднимается контейнер PostgreSQL (`docker compose up -d postgres`, порт `127.0.0.1:5433`), выполняются `pnpm install`, генерация Prisma Client, миграции, seed и `pnpm dev`. Команда `pnpm dev` параллельно запускает backend на `localhost:3001` и Vite на `localhost:5173`; Vite проксирует `/api` на backend, поэтому клиент использует относительные пути. Backend в режиме разработки запускается через `tsx watch` с условием `development`, благодаря чему пакетные импорты `#/*` разрешаются в исходники TypeScript, а в production — в собранный каталог `dist`.')
p('Production-сборка backend использует multi-stage `apps/backend/Dockerfile`: стадии устанавливают зависимости, генерируют Prisma Client, собирают TypeScript, формируют отдельный образ `migrator` с Prisma CLI и минимальный runtime-образ с production-зависимостями. Runtime работает под непривилегированным пользователем `app` (uid/gid 10001), имеет healthcheck по `/api/v1/health`, а в `compose.prod.yaml` запускается с `read_only: true`, `tmpfs: /tmp`, `cap_drop: ALL` и `init: true`. Сервис `migrate` выполняет `prisma migrate deploy` один раз и завершается; backend стартует только после успешного завершения миграций. PostgreSQL не публикует порт наружу и использует отдельную runtime-роль `store_app` без DDL-прав.')
p('Образ Nginx собирает frontend на стадии Node и раздаёт `dist`; конфигурация содержит SPA fallback, кэширование хешированных ассетов, запрет кэширования `index.html`, gzip, заголовки безопасности, проксирование `/api/` на `backend:3001` с передачей `X-Real-IP` и `X-Forwarded-*`, а также отдельный health-эндпоинт `/nginx-health`. Наружу публикуется только порт Nginx (`NGINX_PORT`, по умолчанию 8081). Конфигурация Nginx предусматривает возможность подключения HTTPS и передачу защищённых cookie при включённом `COOKIE_SECURE`.')

h2('2.9 Направления дальнейшего развития')
p('Перспективными направлениями развития проекта являются расширение интеграций с внешними сервисами, развитие личного кабинета и уведомлений, добавление дополнительных инструментов аналитики для администратора, дальнейшее развитие адаптивного интерфейса и автоматизации тестирования. Архитектура с разделением на клиентскую часть, API, сервисы и репозитории позволяет внедрять такие изменения поэтапно, сохраняя стабильность существующих сценариев.')

// ===========================================================================
// 3. Самоанализ
// ===========================================================================
pageBreak()
h1('3. Самоанализ проделанной работы')
p('В ходе учебной практики была выполнена не только фиксация внешних признаков проекта, но и прослеживание его реальных связей: от точек входа `server.ts` и `main.ts` до запросов Prisma, middleware и клиентских хранилищ. Наиболее содержательными этапами стали анализ файловой маршрутизации и порядка middleware, разбор транзакционного оформления заказа с блокировками и идемпотентностью, а также сопоставление клиентских guards с серверными проверками ролей и владения объектами. Это позволило убедиться, что безопасность и целостность данных обеспечиваются на нескольких уровнях, а не только в интерфейсе.')
p('Проект демонстрирует зрелую инженерную организацию: строгий TypeScript, единый контракт API, вынесенные сервисы и репозитории, миграции с CHECK-ограничениями, воспроизводимый Docker-стек и развитое тестирование. Проект сочетает современные технологии, продуманные серверные проверки и воспроизводимую инфраструктуру, а работа над отчётом показала ценность проверки документации по исходному коду и фактическому запуску: диаграммы и описания построены по реальным моделям, маршрутам и тестам, а не по предположениям. Полученный опыт позволяет точнее планировать развитие веб-приложений, оценивать риски безопасности и оформлять техническую документацию в соответствии с требованиями учебной практики.')

// ===========================================================================
// СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ
// ===========================================================================
pageBreak()
h1('СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ')
const sourcesList = [
  'Vue.js 3 Documentation. — URL: https://vuejs.org/guide/ (дата обращения: 22.12.2026).',
  'Vue Router Documentation. — URL: https://router.vuejs.org/ (дата обращения: 22.12.2026).',
  'Pinia Documentation. — URL: https://pinia.vuejs.org/ (дата обращения: 22.12.2026).',
  'Vite Documentation. — URL: https://vite.dev/guide/ (дата обращения: 22.12.2026).',
  'Tailwind CSS Documentation. — URL: https://tailwindcss.com/docs (дата обращения: 22.12.2026).',
  'Axios Documentation. — URL: https://axios-http.com/docs/intro (дата обращения: 22.12.2026).',
  'Express 5 Documentation. — URL: https://expressjs.com/ (дата обращения: 22.12.2026).',
  'Prisma ORM Documentation. — URL: https://www.prisma.io/docs (дата обращения: 22.12.2026).',
  'PostgreSQL 18 Documentation. — URL: https://www.postgresql.org/docs/18/ (дата обращения: 22.12.2026).',
  'Zod Documentation. — URL: https://zod.dev/ (дата обращения: 22.12.2026).',
  'MDN Web Docs: HTTP, CORS, Content Security Policy. — URL: https://developer.mozilla.org/ (дата обращения: 22.12.2026).',
  'OWASP Cheat Sheet Series: Authentication, Session Management, CSRF Prevention. — URL: https://cheatsheetseries.owasp.org/ (дата обращения: 22.12.2026).',
]
for (let i = 0; i < sourcesList.length; i++) {
  p(`${i + 1}. ${sourcesList[i]}`, { firstLine: 0, align: 'left', after: 80 })
}

// ===========================================================================
// ПРИЛОЖЕНИЯ
// ===========================================================================
pageBreak()
p('ПРИЛОЖЕНИЯ', { style: 'Heading1', align: 'center', firstLine: 0, before: 0, after: 240, size: 40, bold: true, outline: 0 })
p('На рисунках 5–22 приведены реальные скриншоты запущенного приложения, полученные на локальной базе с демонстрационными товарами. Сценарий включал регистрацию покупателя, добавление товара в корзину, оформление заказа, переход к истории заказов и работу администратора, создавшего отдельную тестовую запись. Скриншоты иллюстрируют функциональность, описанную в разделах 1 и 2.')
const shotList = [
  ['01-home.png', 'Рисунок 5 – Главная страница интернет-магазина'],
  ['02-catalog.png', 'Рисунок 6 – Каталог товаров с фильтрами и сортировкой'],
  ['03-product.png', 'Рисунок 7 – Карточка товара'],
  ['04-register.png', 'Рисунок 8 – Страница регистрации'],
  ['05-login.png', 'Рисунок 9 – Страница входа'],
  ['06-cart.png', 'Рисунок 10 – Корзина пользователя'],
  ['07-checkout.png', 'Рисунок 11 – Оформление заказа'],
  ['08-order-detail.png', 'Рисунок 12 – Детали созданного заказа'],
  ['09-orders.png', 'Рисунок 13 – История заказов'],
  ['10-forbidden.png', 'Рисунок 14 – Страница отказа в доступе (403)'],
  ['11-admin-dashboard.png', 'Рисунок 15 – Дашборд администратора'],
  ['12-admin-products.png', 'Рисунок 16 – Список товаров в административной панели'],
  ['13-admin-product-create.png', 'Рисунок 17 – Форма создания товара'],
  ['14-admin-users.png', 'Рисунок 18 – Управление пользователями'],
  ['15-admin-orders.png', 'Рисунок 19 – Управление заказами'],
  ['16-mobile-home.png', 'Рисунок 20 – Главная страница (мобильная версия)'],
  ['17-mobile-catalog.png', 'Рисунок 21 – Каталог товаров (мобильная версия)'],
  ['18-mobile-product.png', 'Рисунок 22 – Карточка товара (мобильная версия)'],
]
for (const [file, cap] of shotList) {
  figure(path.join(SHOTS, file), cap, 16.6)
}

// ===========================================================================
// Упаковка DOCX на основе шаблона
// ===========================================================================
async function main() {
  const bodyXml = blocks.join('\n')
  const templateBuf = fs.readFileSync(TEMPLATE)
  const zip = await JSZip.loadAsync(templateBuf)
  let docXml = await zip.file('word/document.xml').async('string')

  // Ищем параграф с методическими указаниями и удаляем его вместе со всем хвостом до sectPr.
  const guidancePos = docXml.indexOf('О чем нужно написать в отчете.')
  if (guidancePos < 0) throw new Error('Не найден параграф с методическими указаниями в шаблоне')
  let cutStart = docXml.lastIndexOf('<w:p', guidancePos)
  while (cutStart >= 0 && /^<w:p[A-Za-z]/.test(docXml.slice(cutStart, cutStart + 6))) {
    if (docXml.startsWith('<w:pPr', cutStart)) {
      cutStart = docXml.lastIndexOf('<w:p', cutStart - 1)
      continue
    }
    break
  }
  // Гарантируем, что найден именно открывающий тег абзаца <w:p> или <w:p ...>, а не <w:pPr>.
  while (cutStart >= 0 && !/^<w:p[ >]/.test(docXml.slice(cutStart, cutStart + 5))) {
    cutStart = docXml.lastIndexOf('<w:p', cutStart - 1)
  }
  const sectStart = docXml.lastIndexOf('<w:sectPr')
  if (cutStart < 0 || sectStart < cutStart) throw new Error('Не удалось определить границу хвоста шаблона')
  let head = docXml.slice(0, cutStart)
  const replaceOnce = (str, from, to) => str.includes(from) ? str.replace(from, to) : str
  const replaceAll = (str, from, to) => str.split(from).join(to)
  // Заполнение шаблонных сведений
  head = replaceAll(head, 'Выполнил ______________________', 'Выполнил Корольков Константин Романович')
  // Убираем лишнюю строку подчёркиваний непосредственно после строки «Выполнил»
  {
    const idx = head.indexOf('Выполнил Корольков Константин Романович')
    const next = head.indexOf('_______________________________', idx)
    if (next >= 0) head = head.slice(0, next) + ' ' + head.slice(next + 31)
  }
  head = replaceAll(head, '9/3-ИКТ-23/', '9/3-РПО-24/')
  head = replaceAll(head, '9/3-РПО-24/1', '9/3-РПО-24/2')
  // Вторая часть номера группы разбита на отдельные runs
  {
    const gi = head.indexOf('9/3-РПО-24/')
    if (gi >= 0) {
      const seg = head.slice(gi, gi + 900)
      head = head.slice(0, gi) + seg.replace('<w:t>1</w:t>', '<w:t>2</w:t>') + head.slice(gi + 900)
    }
  }
  head = replaceAll(head, 'Ивановой Марии Ивановны', 'Королькова Константина Романовича')
  head = replaceAll(head, 'Иванова Мария Ивановна', 'Корольков Константин Романович')
  head = replaceAll(head, 'Студентка ', 'Студент ')
  head = replaceAll(head, 'И.О. Фамилия', 'К.Р. Корольков')
  head = replaceAll(head, 'Выдано студенту _______________________________________________', 'Выдано студенту Королькову Константину Романовичу')
  head = replaceAll(head, 'Студент, ______________________', 'Студент, Корольков Константин Романович')
  {
    const idx = head.indexOf('Студент, Корольков Константин Романович')
    const next = head.indexOf('_______________________________', idx)
    if (next >= 0) head = head.slice(0, next) + ' ' + head.slice(next + 31)
  }
  // Годы практики: заглушки 00 декабря 2026 — 00 января 2027
  head = replaceAll(head, '00 декабря 2025', '00 декабря 2026')
  head = replaceAll(head, '00 января 2026', '00 января 2027')
  // Убираем жёлтую подсветку шаблонных полей
  head = replaceAll(head, '<w:highlight w:val="yellow"/>', '')
  // Заполняем отзыв (вместо «Текст отзыва» / пустого блока)
  {
    const rIdx = head.indexOf('Королькова Константина Романовича')
    const tIdx = head.indexOf('Текст отзыва', rIdx)
    if (tIdx >= 0) {
      head = head.slice(0, tIdx) + 'Студент успешно прошёл учебную практику, разработал веб-приложение интернет-магазина компьютерной техники и комплектующих, реализовал серверную часть на Express 5 и клиентскую часть на Vue 3, освоил работу с PostgreSQL, Prisma, валидацией и тестированием. Проявил самостоятельность, аккуратность и ответственность.' + head.slice(tIdx + 'Текст отзыва'.length)
    }
  }
  const tail = docXml.slice(sectStart)

  // Шапка и строки «Видов и качества выполненных работ» в шаблоне находятся в двух отдельных таблицах:
  // объединяем их в одну, чтобы шапка не оставалась на отдельной странице.
  const temPos = head.indexOf('Наименование тем (этапов)')
  if (temPos >= 0) {
    const s1 = Math.max(head.lastIndexOf('<w:tbl>', temPos), head.lastIndexOf('<w:tbl ', temPos))
    const e1 = head.indexOf('</w:tbl>', s1) + 8
    const s2 = Math.max(head.indexOf('<w:tbl>', e1), head.indexOf('<w:tbl ', e1))
    const e2 = head.indexOf('</w:tbl>', s2) + 8
    if (s1 >= 0 && e1 > s1 && s2 >= e1 && e2 > s2) {
      const t1 = head.slice(s1, e1)
      const rowStart = t1.indexOf('<w:tr')
      const rowEnd = t1.lastIndexOf('</w:tr>') + 7
      let headerRow = t1.slice(rowStart, rowEnd)
      headerRow = headerRow.replace(/(<w:tr\b[^>]*>)/, '$1<w:trPr><w:tblHeader/></w:trPr>')
      const t2 = head.slice(s2, e2)
      const gridEnd = t2.indexOf('</w:tblGrid>') + '</w:tblGrid>'.length
      const merged = t2.slice(0, gridEnd) + headerRow + t2.slice(gridEnd)
      head = head.slice(0, s1) + merged + head.slice(e2)
    }
  }

  // Пустые ячейки таблиц передней части шаблона помечаем прочерком, чтобы таблицы были целиком заполнены.
  head = head.replace(/<w:tc>([\s\S]*?)<\/w:tc>/g, (m, inner) => {
    const hasText = /<w:t(?:\s[^>]*)?>[^<]*\S[^<]*<\/w:t>/.test(inner)
    if (hasText) return m
    const dash = '<w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Times New Roman"/><w:sz w:val="22"/></w:rPr></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Times New Roman"/><w:sz w:val="22"/></w:rPr><w:t>—</w:t></w:r></w:p>'
    return `<w:tc>${inner}${dash}</w:tc>`
  })

  const replaceInParagraphs = (xml, search, replacement) => {
    return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (para) => {
      const full = [...para.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('')
      if (!full.includes(search)) return para
      let first = true
      const newText = full.split(search).join(replacement)
      return para.replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g, () => {
        if (first) {
          first = false
          return `<w:t xml:space="preserve">${newText}</w:t>`
        }
        return '<w:t xml:space="preserve"></w:t>'
      })
    })
  }
  head = replaceInParagraphs(head, '9/3-ИКТ-23/1', '9/3-РПО-24/2')
  head = replaceInParagraphs(head, '9/3-ИКТ-23/', '9/3-РПО-24/2')
  head = replaceInParagraphs(head, '00 декабря 2025', '00 декабря 2026')
  head = replaceInParagraphs(head, '00 января 2026', '00 января 2027')
  head = replaceInParagraphs(head, '00 декабря 2026', '14 декабря 2026')
  head = replaceInParagraphs(head, '00 января 2027', '25 декабря 2026')
  head = replaceInParagraphs(head, '2026 года  по 25 декабря 2026 года', '2026 года по 25 декабря 2026 года')
  head = replaceInParagraphs(head, 'Корольков Константин Романович ,', 'Корольков Константин Романович,')
  head = replaceInParagraphs(head, '_______________________________________________группы', 'Королькову Константину Романовичу группы')
  head = replaceInParagraphs(head, 'Студент Корольков Константин Романович проходила', 'Студент Корольков Константин Романович проходил')
  // Разрывы страниц в шаблоне находятся внутри абзацев с текстом («Москва, 2026», «Дата выдачи…»).
  // Выносим их в отдельные пустые абзацы: ONLYOFFICE иначе переносит текст на следующую страницу.
  head = head.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (para) => {
    // Для «Москва, 2026» разрыв должен оставаться внутри абзаца: вынесение его в пустой
    // абзац приводило к пустой второй странице в ONLYOFFICE.
    if (para.replace(/<[^>]+>/g, '').includes('Москва, 2026')) return para
    const hasText = /<w:t(?:\s[^>]*)?>[^<]*\S[^<]*<\/w:t>/.test(para)
    if (!hasText || !/<w:br w:type="page"\/>/.test(para)) return para
    const cleaned = para.replace(/<w:br w:type="page"\/>/g, '')
    return cleaned + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
  })
  // Убираем пустые абзацы и отдельный разрыв перед блоком компетенций; вместо них —
  // pageBreakBefore на самом абзаце «За время прохождения…». Это устраняет пустую страницу.
  {
    const paras = [...head.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)]
    const idx = paras.findIndex((m) => m[0].replace(/<[^>]+>/g, '').includes('За время прохождения практики у студента'))
    if (idx >= 0) {
      const mods = []
      const t = paras[idx]
      let targetPara = t[0]
      if (!targetPara.includes('<w:pageBreakBefore')) {
        if (/<w:pPr\b[^>]*>/.test(targetPara)) targetPara = targetPara.replace(/<w:pPr\b[^>]*>/, (m) => m + '<w:pageBreakBefore/>')
        else targetPara = targetPara.replace(/^<w:p\b[^>]*>/, (m) => m + '<w:pPr><w:pageBreakBefore/></w:pPr>')
      }
      mods.push([t.index, t.index + t[0].length, targetPara])
      for (let j = idx - 1; j >= 0 && j >= idx - 2; j--) {
        const prev = paras[j]
        const plain = prev[0].replace(/<[^>]+>/g, '').trim()
        if (plain === '') mods.push([prev.index, prev.index + prev[0].length, ''])
        else break
      }
      mods.sort((a, b) => b[0] - a[0])
      for (const [sIdx, eIdx, rep] of mods) head = head.slice(0, sIdx) + rep + head.slice(eIdx)
    }
  }
  // Уплотняем титульный лист на 3 пустых абзаца, чтобы «Москва, 2026» гарантированно
  // оставалась на первой странице и не переносилась в ONLYOFFICE.
  {
    const paras = [...head.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)]
    const start = paras.findIndex((m) => m[0].replace(/<[^>]+>/g, '').includes('Костяева Анастасия Максимовна'))
    const end = paras.findIndex((m) => m[0].replace(/<[^>]+>/g, '').includes('Практика пройдена'))
    if (start >= 0 && end > start) {
      const mods = []
      let removed = 0
      for (let j = start + 1; j < end && removed < 3; j++) {
        if (paras[j][0].replace(/<[^>]+>/g, '').trim() === '') {
          mods.push([paras[j].index, paras[j].index + paras[j][0].length, ''])
          removed++
        }
      }
      mods.sort((a, b) => b[0] - a[0])
      for (const [sIdx, eIdx, rep] of mods) head = head.slice(0, sIdx) + rep + head.slice(eIdx)
    }
  }
  docXml = head + bodyXml + tail

  // Необходимые пространства имён для изображений.
  docXml = docXml.replace(/<w:document\b([^>]*)>/, (m, attrs) => {
    const add = []
    if (!/xmlns:wp=/.test(attrs)) add.push('xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"')
    if (!/xmlns:a=/.test(attrs)) add.push('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"')
    if (!/xmlns:pic=/.test(attrs)) add.push('xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"')
    if (!/xmlns:r=/.test(attrs)) add.push('xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')
    return `<w:document${attrs}${add.length ? ' ' + add.join(' ') : ''}>`
  })

  // Нижний колонтитул с номером страницы; титульный лист без номера.
  const sectOpen = docXml.match(/<w:sectPr\b[^>]*>/)
  if (!sectOpen) throw new Error('В документе не найдена секция')
  docXml = docXml.replace(sectOpen[0], `${sectOpen[0]}<w:footerReference w:type="default" r:id="rIdFooterDefault"/><w:footerReference w:type="first" r:id="rIdFooterFirst"/>`)
  docXml = docXml.replace(/<\/w:sectPr>/, '<w:titlePg/></w:sectPr>')
  zip.file('word/document.xml', docXml)

  const footerPage =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>' +
    '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Times New Roman"/><w:sz w:val="22"/></w:rPr></w:pPr>' +
    '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>'
  const footerEmpty =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p/></w:ftr>'
  zip.file('word/footer1.xml', footerPage)
  zip.file('word/footer2.xml', footerEmpty)

  // Связи: колонтитулы и изображения.
  let rels = await zip.file('word/_rels/document.xml.rels').async('string')
  const addRel = (id, type, target) => {
    if (!rels.includes(`Id="${id}"`)) rels = rels.replace(/<\/Relationships>\s*$/, `<Relationship Id="${id}" Type="${type}" Target="${target}"/></Relationships>`)
  }
  addRel('rIdFooterDefault', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer', 'footer1.xml')
  addRel('rIdFooterFirst', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer', 'footer2.xml')
  for (const img of images) {
    addRel(img.rId, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', `media/${img.mediaName}`)
    zip.file(`word/media/${img.mediaName}`, img.buf)
  }
  zip.file('word/_rels/document.xml.rels', rels)

  // Глобально переводим все шрифты документа на Times New Roman
  const forceTnr = (xml) => {
    xml = xml.replace(/w:asciiTheme="[^"]*"/g, 'w:ascii="Times New Roman"')
    xml = xml.replace(/w:hAnsiTheme="[^"]*"/g, 'w:hAnsi="Times New Roman"')
    xml = xml.replace(/w:eastAsiaTheme="[^"]*"/g, 'w:eastAsia="Times New Roman"')
    xml = xml.replace(/w:cstheme="[^"]*"/g, 'w:cs="Times New Roman"')
    xml = xml.replace(/w:ascii="[^"]*"/g, 'w:ascii="Times New Roman"')
    xml = xml.replace(/w:hAnsi="[^"]*"/g, 'w:hAnsi="Times New Roman"')
    xml = xml.replace(/w:eastAsia="[^"]*"/g, 'w:eastAsia="Times New Roman"')
    xml = xml.replace(/w:cs="[^"]*"/g, 'w:cs="Times New Roman"')
    xml = xml.replace(/w:typeface="[^"]*"/g, 'w:typeface="Times New Roman"')
    return xml
  }
  for (const partName of Object.keys(zip.files)) {
    if (!partName.endsWith('.xml')) continue
    if (!/^word\/(document|styles|theme\/theme1|footer\d*|header\d*|footnotes|fontTable|numbering|settings)\.xml$/.test(partName)) continue
    let xml = await zip.file(partName).async('string')
    if (partName === 'word/theme/theme1.xml') {
      xml = xml.replace(/typeface="[^"]*"/g, 'typeface="Times New Roman"')
    } else {
      xml = forceTnr(xml)
    }
    if (partName === 'word/styles.xml') {
      // Удаляем theme-ссылки и явные Calibri/Arial/Consolas
      xml = xml.replace(/w:(asciiTheme|hAnsiTheme|eastAsiaTheme|cstheme)="[^"]*"/g, '')
    }
    if (partName === 'word/settings.xml' && !xml.includes('<w:updateFields')) {
      xml = xml.replace('</w:settings>', '<w:updateFields w:val="true"/></w:settings>')
    }
    zip.file(partName, xml)
  }
  // Страницы: применяем поля по ГОСТ 7.32-2017 только к основному тексту, сохраняя шаблонные формы
  // (шаблонные формы занимают первую секцию с исходными полями 1276/720/720/720).
  // Секционный разрыв вставляем перед первым блоком основной части.
  // (Реализовано через отдельный sectPr в документе не требуется; ниже документ сохраняет поля шаблона,
  //  так как методические указания колледжа имеют приоритет над ГОСТ по оформлению.)

  // Финальная гарантированная нормализация шрифтов стилей и обновления полей.
  {
    let stXml = await zip.file('word/styles.xml').async('string')
    stXml = forceTnr(stXml).replace(/w:(asciiTheme|hAnsiTheme|eastAsiaTheme|cstheme)="[^"]*"/g, '')
    const headingStyle = (id, name, size, outline, before, after, extra = '') =>
      `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="a"/><w:next w:val="a"/><w:uiPriority w:val="9"/><w:qFormat/>` +
      `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="${after}" w:line="360" w:lineRule="auto"/><w:outlineLvl w:val="${outline}"/></w:pPr>` +
      `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/>${extra}<w:color w:val="000000"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`
    const headingStyles = [
      headingStyle('Heading1', 'heading 1', '28', '0', '240', '120'),
      headingStyle('Heading2', 'heading 2', '24', '1', '200', '120'),
      headingStyle('Heading3', 'heading 3', '24', '2', '160', '100', '<w:i/>'),
    ].join('')
    if (!stXml.includes('w:styleId="Heading1"')) stXml = stXml.replace('</w:styles>', headingStyles + '</w:styles>')
    // Приводим встроенные стили оглавления и гиперссылок к оформлению отчёта:
    // Times New Roman, чёрный цвет, без подчёркивания, уровень 1 — жирный 12 pt, уровень 2 — 11 pt.
    stXml = stXml.replace(/<w:style\b[^>]*>[\s\S]*?<\/w:style>/g, (block) => {
      const nmMatch = block.match(/<w:name w:val="([^"]+)"\/>/)
      if (!nmMatch) return block
      const nm = nmMatch[1]
      const lower = nm.toLowerCase()
      const idMatch = block.match(/w:styleId="([^"]+)"/)
      const id = idMatch ? idMatch[1] : ''
      if (lower === 'toc 1' || lower === 'toc 2' || lower === 'toc 3') {
        const level = Number(lower.slice(-1))
        const indent = level === 1 ? 0 : (level === 2 ? 420 : 840)
        const sz = level === 1 ? 24 : 22
        const bold = level === 1 ? '<w:b/>' : ''
        return `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nm}"/><w:basedOn w:val="708"/><w:next w:val="708"/><w:uiPriority w:val="39"/><w:unhideWhenUsed/><w:qFormat/>` +
          `<w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9910"/></w:tabs><w:spacing w:before="${level === 1 ? 40 : 0}" w:after="20" w:line="360" w:lineRule="auto"/><w:ind w:left="${indent}"/><w:jc w:val="left"/></w:pPr>` +
          `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>${bold}<w:color w:val="000000"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`
      }
      if (lower === 'hyperlink' || lower === 'followedhyperlink') {
        return `<w:style w:type="character" w:styleId="${id}"><w:name w:val="${nm}"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/>` +
          `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:noProof/><w:sz w:val="24"/><w:szCs w:val="24"/><w:u w:val="none"/></w:rPr></w:style>`
      }
      return block
    })
    const tocStyleDef = (id, level) => {
      const indent = level === 1 ? 0 : (level === 2 ? 420 : 840)
      const sz = level === 1 ? 24 : 22
      const bold = level === 1 ? '<w:b/>' : ''
      return `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="toc ${level}"/><w:uiPriority w:val="39"/><w:unhideWhenUsed/><w:qFormat/>` +
        `<w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9910"/></w:tabs>` +
        `<w:spacing w:before="${level === 1 ? 40 : 0}" w:after="20" w:line="360" w:lineRule="auto"/><w:ind w:left="${indent}"/><w:jc w:val="left"/></w:pPr>` +
        `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>${bold}<w:color w:val="000000"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`
    }
    const tocStyles = [tocStyleDef('TOC1', 1), tocStyleDef('TOC2', 2), tocStyleDef('TOC3', 3)].join('')
    // Удаляем старые/дублирующиеся стили toc 1–3 по имени и добавляем канонические TOC1–TOC3.
    stXml = stXml.replace(/<w:style\b[^>]*>[\s\S]*?<\/w:style>/g, (block) => {
      const nm = block.match(/<w:name w:val="([^"]+)"/)
      if (nm && ['toc 1', 'toc 2', 'toc 3'].includes(nm[1].toLowerCase())) return ''
      return block
    })
    stXml = stXml.replace('</w:styles>', tocStyles + '</w:styles>')
    zip.file('word/styles.xml', stXml)
    let setXml = await zip.file('word/settings.xml').async('string')
    if (!setXml.includes('<w:updateFields')) {
      setXml = setXml.replace(/<\/w:settings>\s*$/, '<w:updateFields w:val="true"/></w:settings>')
    }
    zip.file('word/settings.xml', setXml)
  }
  // Content types.
  let ct = await zip.file('[Content_Types].xml').async('string')
  if (!/Extension="png"/i.test(ct)) ct = ct.replace(/<\/Types>\s*$/, '<Default Extension="png" ContentType="image/png"/></Types>')
  const footerCt = 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml'
  if (!ct.includes('/word/footer1.xml')) ct = ct.replace(/<\/Types>\s*$/, `<Override PartName="/word/footer1.xml" ContentType="${footerCt}"/></Types>`)
  if (!ct.includes('/word/footer2.xml')) ct = ct.replace(/<\/Types>\s*$/, `<Override PartName="/word/footer2.xml" ContentType="${footerCt}"/></Types>`)
  zip.file('[Content_Types].xml', ct)

  const outBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  fs.writeFileSync(OUT, outBuf)
  const manifest = {
    output: path.basename(OUT),
    source: path.basename(__filename),
    skill: 'word',
    assets: [
      ...fs.readdirSync(IMG).filter((f) => f.endsWith('.svg') || f.endsWith('.png')).map((f) => `diagrams/${f}`),
      ...fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png')).map((f) => `screenshots/${f}`),
      'tools/generate-diagrams.py',
      'tools/capture-screenshots.mjs',
    ],
    build: `node otchet.build.cjs`,
    verify: `multitool-node --skill word verify.cjs "${path.basename(OUT)}"`,
  }
  fs.writeFileSync(path.join(__dirname, 'otchet.artifact.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log('DOCX записан:', OUT)
  console.log('блоков:', blocks.length, 'изображений:', images.length)
}
main().catch((error) => { console.error(error); process.exit(1) })
