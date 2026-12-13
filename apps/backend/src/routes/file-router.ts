import { readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { Router, type RequestHandler } from 'express'

import { AppError } from '#/lib/errors'
import { logger } from '#/lib/logger'
import { createValidationMiddleware, type ValidationSchemas } from '#/middleware/validate'

export const HTTP_METHODS = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
  'HEAD',
] as const

export type HttpMethod = (typeof HTTP_METHODS)[number]

const ALLOWED_EXPORTS = [...HTTP_METHODS, 'middleware', 'validation'] as const
const ALLOWED_EXPORT_NAMES = new Set<string>(ALLOWED_EXPORTS)
const METHOD_NAMES = new Set<string>(HTTP_METHODS)
const VALIDATION_KEYS = new Set(['body', 'query', 'params', 'headers'])

const ROUTE_EXTENSIONS = new Set(['.ts', '.js', '.mjs'])
const STATIC_SEGMENT = /^[A-Za-z0-9~._-]+$/
const PARAM_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

export type RouteLoaderErrorCode =
  | 'API_DIR_NOT_FOUND'
  | 'MODULE_OUTSIDE_API_DIR'
  | 'INVALID_SEGMENT'
  | 'INVALID_MODULE_EXPORT'
  | 'INVALID_VALIDATION'
  | 'MISSING_VALIDATION'
  | 'DUPLICATE_ROUTE'
  | 'ROUTE_CONFLICT'

export class RouteLoaderError extends Error {
  readonly code: RouteLoaderErrorCode

  constructor(code: RouteLoaderErrorCode, message: string) {
    super(message)
    this.name = 'RouteLoaderError'
    this.code = code
  }
}

export interface RouteModule {
  GET?: RequestHandler | RequestHandler[]
  POST?: RequestHandler | RequestHandler[]
  PUT?: RequestHandler | RequestHandler[]
  PATCH?: RequestHandler | RequestHandler[]
  DELETE?: RequestHandler | RequestHandler[]
  OPTIONS?: RequestHandler | RequestHandler[]
  HEAD?: RequestHandler | RequestHandler[]
  middleware?: RequestHandler[]
  /** Схемы по HTTP-методам: каждый экспортированный метод обязан иметь запись. */
  validation?: Partial<Record<HttpMethod, ValidationSchemas>>
}

export interface RouteDefinition {
  method: HttpMethod
  /** Итоговый Express-путь, например `/products/:id`. */
  path: string
  /** Путь с нормализованными параметрами, например `/products/:param`. */
  shape: string
  /** Абсолютный путь к endpoint-файлу. */
  file: string
  /** Схемы, применённые к этому маршруту. */
  validation: ValidationSchemas
  handlers: RequestHandler[]
}

export interface FileRouterOptions {
  /** Директория сканирования. По умолчанию — `api` рядом с этим модулем. */
  apiDir?: string
}

export interface RouteFile {
  file: string
  segments: string[]
}

function isRouteFile(name: string): boolean {
  if (name.startsWith('_') || name.startsWith('.')) {
    return false
  }

  if (name.endsWith('.d.ts') || name.endsWith('.d.js') || name.endsWith('.d.mts')) {
    return false
  }

  if (name.includes('.test.') || name.includes('.spec.')) {
    return false
  }

  return ROUTE_EXTENSIONS.has(path.extname(name))
}

function isSkippedEntry(name: string): boolean {
  return name.startsWith('_') || name.startsWith('.') || name === 'node_modules'
}

/**
 * `[id]` → `:id`, остальное — статический сегмент.
 */
function convertSegment(segment: string): string {
  if (segment.startsWith('[') || segment.endsWith(']')) {
    if (!segment.startsWith('[') || !segment.endsWith(']') || segment.length < 3) {
      throw new RouteLoaderError(
        'INVALID_SEGMENT',
        `Некорректное имя динамического сегмента «${segment}»: ожидается «[param]».`,
      )
    }

    const paramName = segment.slice(1, -1)

    if (!PARAM_NAME.test(paramName)) {
      throw new RouteLoaderError(
        'INVALID_SEGMENT',
        `Некорректное имя параметра в сегменте «${segment}»: допустимы латиница, цифры и «_», первый символ — не цифра.`,
      )
    }

    return `:${paramName}`
  }

  if (!STATIC_SEGMENT.test(segment)) {
    throw new RouteLoaderError(
      'INVALID_SEGMENT',
      `Некорректное имя сегмента маршрута «${segment}»: допустимы латиница, цифры, «-», «_», «.», «~».`,
    )
  }

  return segment
}

/**
 * `index` → URL родительской директории, `[id]` → `:id` (в т.ч. в папках).
 */
function toPathSegments(segments: string[], baseName: string): string[] {
  const directories = segments.map(convertSegment)

  if (baseName === 'index') {
    return directories
  }

  return [...directories, convertSegment(baseName)]
}

function toExpressPath(pathSegments: string[]): string {
  return pathSegments.length === 0 ? '/' : `/${pathSegments.join('/')}`
}

function toShape(expressPath: string): string {
  return expressPath
    .split('/')
    .map((segment) => (segment.startsWith(':') ? ':param' : segment))
    .join('/')
}

async function collectRouteFiles(
  dir: string,
  segments: string[],
): Promise<RouteFile[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: RouteFile[] = []

  for (const entry of [...entries].sort((left, right) => left.name.localeCompare(right.name))) {
    if (isSkippedEntry(entry.name)) {
      continue
    }

    const entryPath = path.join(dir, entry.name)

    // symlink разворачивается через stat: реальный путь потом проверяет assertInsideApiDir
    const isDirectory = entry.isDirectory()
    const isSymbolicLink = entry.isSymbolicLink()

    if (isDirectory || (isSymbolicLink && (await stat(entryPath)).isDirectory())) {
      files.push(...(await collectRouteFiles(entryPath, [...segments, entry.name])))
      continue
    }

    if (!(entry.isFile() || isSymbolicLink) || !isRouteFile(entry.name)) {
      continue
    }

    files.push({ file: entryPath, segments: [...segments, path.parse(entry.name).name] })
  }

  return files
}

async function assertInsideApiDir(file: string, apiDir: string): Promise<string> {
  const [resolvedApiDir, resolvedFile] = await Promise.all([realpath(apiDir), realpath(file)])
  const relative = path.relative(resolvedApiDir, resolvedFile)

  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new RouteLoaderError(
      'MODULE_OUTSIDE_API_DIR',
      `Файл маршрута «${file}» находится вне директории API «${resolvedApiDir}» (path traversal запрещён).`,
    )
  }

  return resolvedFile
}

function assertHandler(value: unknown, name: string, file: string): RequestHandler[] {
  const handlers = Array.isArray(value) ? value : [value]

  if (handlers.length === 0) {
    throw new RouteLoaderError(
      'INVALID_MODULE_EXPORT',
      `Экспорт «${name}» в «${file}» пуст: ожидается RequestHandler или непустой массив RequestHandler.`,
    )
  }

  for (const handler of handlers) {
    if (typeof handler !== 'function') {
      throw new RouteLoaderError(
        'INVALID_MODULE_EXPORT',
        `Экспорт «${name}» в «${file}» содержит значение типа «${typeof handler}», ожидается RequestHandler.`,
      )
    }
  }

  return handlers
}

/**
 * Проверяет контракт модуля: только HTTP-методы и опциональный `middleware`.
 * Модуль без единого разрешённого экспорта считается не-endpoint модулем и пропускается.
 */
export function validateRouteModule(module: unknown, file: string): RouteModule | null {
  const namespace = module as Record<string, unknown>
  const keys = Object.keys(namespace)

  if (!keys.some((key) => ALLOWED_EXPORT_NAMES.has(key))) {
    return null
  }

  const unknownExports = keys.filter((key) => !ALLOWED_EXPORT_NAMES.has(key))

  if (unknownExports.length > 0) {
    throw new RouteLoaderError(
      'INVALID_MODULE_EXPORT',
      `Недопустимые экспорты в «${file}»: ${unknownExports.join(', ')}. ` +
        `Endpoint-файл может экспортировать только ${ALLOWED_EXPORTS.join(', ')}.`,
    )
  }

  const result: RouteModule = {}

  for (const key of keys) {
    if (!METHOD_NAMES.has(key)) {
      continue
    }

    const handlers = assertHandler(namespace[key], key, file)
    result[key as HttpMethod] = handlers.length === 1 ? handlers[0] : handlers
  }

  if (namespace['middleware'] !== undefined) {
    const middleware = assertHandler(namespace['middleware'], 'middleware', file)
    result.middleware = middleware
  }

  if (namespace['validation'] !== undefined) {
    const raw = namespace['validation']

    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new RouteLoaderError(
        'INVALID_VALIDATION',
        `validation в «${file}» должен быть объектом: { METHOD: { body, query, params, headers } }.`,
      )
    }

    const validation: Partial<Record<HttpMethod, ValidationSchemas>> = {}

    for (const [method, schemas] of Object.entries(raw)) {
      if (!METHOD_NAMES.has(method)) {
        throw new RouteLoaderError(
          'INVALID_VALIDATION',
          `validation в «${file}» содержит неизвестный HTTP-метод «${method}».`,
        )
      }

      if (typeof schemas !== 'object' || schemas === null || Array.isArray(schemas)) {
        throw new RouteLoaderError(
          'INVALID_VALIDATION',
          `Схемы ${method} в «${file}» должны быть объектом с body/query/params/headers.`,
        )
      }

      const unknownSources = Object.keys(schemas).filter((key) => !VALIDATION_KEYS.has(key))

      if (unknownSources.length > 0) {
        throw new RouteLoaderError(
          'INVALID_VALIDATION',
          `В ${method} «${file}» неизвестные источники валидации: ${unknownSources.join(', ')}.`,
        )
      }

      validation[method as HttpMethod] = schemas as ValidationSchemas
    }

    for (const method of Object.keys(validation)) {
      if (!result[method as HttpMethod]) {
        throw new RouteLoaderError(
          'INVALID_VALIDATION',
          `validation в «${file}» объявляет ${method}, но этот HTTP-метод не экспортирован.`,
        )
      }
    }

    result.validation = validation
  }

  for (const method of HTTP_METHODS) {
    if (result[method] && !result.validation?.[method]) {
      throw new RouteLoaderError(
        'MISSING_VALIDATION',
        `Метод ${method} в «${file}» не объявляет схемы в экспорте validation.`,
      )
    }
  }

  return result
}

function assertNoConflicts(routes: RouteDefinition[]): void {
  const byPath = new Map<string, RouteDefinition>()
  const byMethodAndShape = new Map<string, RouteDefinition>()

  for (const route of routes) {
    const pathOwner = byPath.get(route.path)

    if (pathOwner && pathOwner.file !== route.file) {
      const sameMethod = pathOwner.method === route.method
      const detail = [
        `«${pathOwner.file}» (${pathOwner.method})`,
        `«${route.file}» (${route.method})`,
      ].join(' и ')

      if (sameMethod) {
        throw new RouteLoaderError(
          'DUPLICATE_ROUTE',
          `Дубликат маршрута ${route.method} ${route.path}: объявлен в двух файлах — ${detail}.`,
        )
      }

      throw new RouteLoaderError(
        'ROUTE_CONFLICT',
        `Конфликт маршрутов: путь ${route.path} объявлен в двух файлах — ${detail}. ` +
          'Типичная причина — `foo.ts` рядом с `foo/index.ts`.',
      )
    }

    byPath.set(route.path, route)

    const key = `${route.method} ${route.shape}`
    const shapeOwner = byMethodAndShape.get(key)

    if (shapeOwner) {
      throw new RouteLoaderError(
        'DUPLICATE_ROUTE',
        `Дубликат маршрута ${route.method} ${route.shape}: «${shapeOwner.path}» (${shapeOwner.file}) ` +
          `и «${route.path}» (${route.file}) совпадают по форме с динамическими сегментами.`,
      )
    }

    byMethodAndShape.set(key, route)
  }
}

/**
 * Статические сегменты регистрируются раньше динамических,
 * чтобы `/products/featured` не перехватывался `/products/:id`.
 */
function compareRoutes(left: RouteDefinition, right: RouteDefinition): number {
  const leftSegments = left.path.split('/').filter(Boolean)
  const rightSegments = right.path.split('/').filter(Boolean)
  const limit = Math.min(leftSegments.length, rightSegments.length)

  for (let index = 0; index < limit; index += 1) {
    const leftSegment = leftSegments[index] ?? ''
    const rightSegment = rightSegments[index] ?? ''
    const leftDynamic = leftSegment.startsWith(':')
    const rightDynamic = rightSegment.startsWith(':')

    if (leftDynamic !== rightDynamic) {
      return leftDynamic ? 1 : -1
    }

    if (leftSegment !== rightSegment) {
      return leftSegment < rightSegment ? -1 : 1
    }
  }

  if (leftSegments.length !== rightSegments.length) {
    return leftSegments.length - rightSegments.length
  }

  if (left.file !== right.file) {
    return left.file < right.file ? -1 : 1
  }

  return HTTP_METHODS.indexOf(left.method) - HTTP_METHODS.indexOf(right.method)
}

/**
 * Порядок методов в заголовке `Allow`: сначала идемпотентные, затем изменяющие.
 */
const ALLOW_ORDER: readonly HttpMethod[] = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
]

/**
 * Разрешённые методы пути: методы из файла плюс неявные `HEAD` (при наличии `GET`)
 * и `OPTIONS` (его обслуживает fallback либо явный экспорт).
 */
function collectAllowedMethods(group: RouteDefinition[]): HttpMethod[] {
  const allowed = new Set<HttpMethod>()

  for (const route of group) {
    allowed.add(route.method)
  }

  if (allowed.has('GET')) {
    allowed.add('HEAD')
  }

  allowed.add('OPTIONS')

  return ALLOW_ORDER.filter((method) => allowed.has(method))
}

/**
 * Fallback для пути: методы уже зарегистрированы, поэтому сюда попадают только
 * неподдерживаемые. Отвечает 405 через AppError, чтобы ошибку обработал
 * единый error-handler, а не 404-хендлер.
 */
function createMethodNotAllowedHandler(
  routePath: string,
  allowed: HttpMethod[],
): RequestHandler {
  const allow = allowed.join(', ')

  return (req, res, next) => {
    res.setHeader('Allow', allow)

    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }

    next(
      new AppError(
        405,
        'METHOD_NOT_ALLOWED',
        `Метод ${req.method} не поддерживается для ${routePath}`,
        { method: req.method, allowed },
      ),
    )
  }
}

function registerRoutes(router: Router, routes: RouteDefinition[]): void {
  const register: Record<HttpMethod, (routePath: string, ...handlers: RequestHandler[]) => void> =
    {
      GET: (routePath, ...handlers) => router.get(routePath, ...handlers),
      POST: (routePath, ...handlers) => router.post(routePath, ...handlers),
      PUT: (routePath, ...handlers) => router.put(routePath, ...handlers),
      PATCH: (routePath, ...handlers) => router.patch(routePath, ...handlers),
      DELETE: (routePath, ...handlers) => router.delete(routePath, ...handlers),
      OPTIONS: (routePath, ...handlers) => router.options(routePath, ...handlers),
      HEAD: (routePath, ...handlers) => router.head(routePath, ...handlers),
    }

  let index = 0

  // маршруты отсортированы, поэтому все методы одного пути идут подряд
  while (index < routes.length) {
    const first = routes[index]

    if (!first) {
      break
    }

    const group: RouteDefinition[] = []

    while (index < routes.length && routes[index]?.path === first.path) {
      const route = routes[index]

      if (route) {
        group.push(route)
      }

      index += 1
    }

    for (const route of group) {
      register[route.method](route.path, ...route.handlers)
    }

    router.all(first.path, createMethodNotAllowedHandler(first.path, collectAllowedMethods(group)))
  }
}

/**
 * Обходит директорию API, динамически импортирует endpoint-модули
 * и собирает Express Router. Возвращает зарегистрированные маршруты.
 */
export async function discoverRoutes(apiDir: string): Promise<RouteDefinition[]> {
  const resolvedApiDir = path.resolve(apiDir)

  try {
    const info = await stat(resolvedApiDir)

    if (!info.isDirectory()) {
      throw new RouteLoaderError(
        'API_DIR_NOT_FOUND',
        `Директория API «${resolvedApiDir}» не является директорией.`,
      )
    }
  } catch (error) {
    if (error instanceof RouteLoaderError) {
      throw error
    }

    throw new RouteLoaderError(
      'API_DIR_NOT_FOUND',
      `Директория API «${resolvedApiDir}» недоступна: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  const files = await collectRouteFiles(resolvedApiDir, [])
  const routes: RouteDefinition[] = []

  for (const routeFile of files) {
    const file = await assertInsideApiDir(routeFile.file, resolvedApiDir)
    const baseName = routeFile.segments.at(-1) ?? ''
    const pathSegments = toPathSegments(routeFile.segments.slice(0, -1), baseName)
    const expressPath = toExpressPath(pathSegments)

    const imported = (await import(pathToFileURL(file).href)) as Record<string, unknown>
    const routeModule = validateRouteModule(imported, file)

    if (!routeModule) {
      logger.debug({ file }, 'Модуль в api/ пропущен: не экспортирует HTTP-методы')
      continue
    }

    const middleware = routeModule.middleware ?? []
    let registered = 0

    for (const method of HTTP_METHODS) {
      const handler = routeModule[method]

      if (!handler) {
        continue
      }

      const handlers = Array.isArray(handler) ? handler : [handler]
      const validation = routeModule.validation?.[method]

      if (!validation) {
        // Защита от прямой передачи RouteModule в обход validateRouteModule.
        throw new RouteLoaderError(
          'MISSING_VALIDATION',
          `Метод ${method} в «${file}» не имеет схем валидации.`,
        )
      }

      routes.push({
        method,
        path: expressPath,
        shape: toShape(expressPath),
        file,
        validation,
        handlers: [...middleware, createValidationMiddleware(validation), ...handlers],
      })

      registered += 1
    }

    if (registered === 0) {
      logger.debug({ file }, 'Endpoint-файл не экспортирует HTTP-методы, пропущен')
    }
  }

  assertNoConflicts(routes)

  return routes.sort(compareRoutes)
}

/**
 * Router файловой маршрутизации. По умолчанию сканирует директорию `api`,
 * лежащую рядом с этим модулем (`src/api` в dev, `dist/api` в prod).
 */
export async function createFileRouter(options: FileRouterOptions = {}): Promise<Router> {
  const apiDir =
    options.apiDir ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'api')

  const routes = await discoverRoutes(apiDir)
  const router = Router()

  registerRoutes(router, routes)

  logger.debug(
    { apiDir, routes: routes.map((route) => `${route.method} ${route.path}`) },
    'Файловые маршруты API зарегистрированы',
  )

  return router
}
