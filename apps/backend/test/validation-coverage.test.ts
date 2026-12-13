import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Request, Response } from 'express'
import { describe, expect, it } from 'vitest'

import { isValidationMiddleware } from '#/middleware/validate'
import {
  discoverRoutes,
  RouteLoaderError,
  validateRouteModule,
} from '#/routes/file-router'

const apiDir = path.resolve(process.cwd(), 'src/api')

const handler = (_req: Request, res: Response): void => {
  res.end()
}

async function collectRouteFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    const file = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      files.push(...(await collectRouteFiles(file)))
      continue
    }

    if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(file)
    }
  }

  return files
}

describe('покрытие валидацией: зарегистрированные маршруты', () => {
  it('каждый маршрут имеет validation middleware перед контроллером', async () => {
    const routes = await discoverRoutes(apiDir)

    expect(routes.length).toBe(28)

    for (const route of routes) {
      const index = route.handlers.findIndex(isValidationMiddleware)

      expect(index, `${route.method} ${route.path}`).toBeGreaterThanOrEqual(0)
      expect(index, `${route.method} ${route.path}`).toBeLessThan(route.handlers.length - 1)
      expect(route.validation, `${route.method} ${route.path}`).toBeTypeOf('object')
    }
  })

  it('loader отклоняет endpoint без схем валидации', () => {
    let error: unknown

    try {
      validateRouteModule({ GET: handler }, 'no-validation.ts')
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(RouteLoaderError)
    expect((error as RouteLoaderError).code).toBe('MISSING_VALIDATION')
  })

  it('loader отклоняет неизвестный HTTP-метод в validation', () => {
    let error: unknown

    try {
      validateRouteModule(
        { GET: handler, validation: { POST: {} } },
        'unknown-method.ts',
      )
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(RouteLoaderError)
    expect((error as RouteLoaderError).code).toBe('INVALID_VALIDATION')
  })

  it('loader отклоняет неизвестный источник в validation', () => {
    let error: unknown

    try {
      validateRouteModule(
        { GET: handler, validation: { GET: { cookies: {} } } },
        'unknown-source.ts',
      )
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(RouteLoaderError)
    expect((error as RouteLoaderError).code).toBe('INVALID_VALIDATION')
  })

  it('пустая конфигурация для метода допустима', () => {
    const result = validateRouteModule(
      { GET: handler, validation: { GET: {} } },
      'empty.ts',
    )

    expect(result?.validation?.GET).toEqual({})
  })
})

describe('покрытие валидацией: исходники endpoint', () => {
  it('каждый файл с HTTP-методом объявляет validation для каждого метода', async () => {
    const files = await collectRouteFiles(apiDir)

    for (const file of files) {
      const source = await readFile(file, 'utf8')
      const methods = [...source.matchAll(/export const (GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g)]

      if (methods.length === 0) {
        continue
      }

      expect(source, `${file}: нет экспорта validation`).toMatch(/export const validation\b/)

      const validationBlock = source.match(/export const validation[\s\S]*?=\s*\{([\s\S]*?)\n\}/)?.[1] ?? source

      for (const match of methods) {
        const method = match[1]
        expect(validationBlock, `${file}: ${method} без схемы`).toMatch(
          new RegExp(`\\b${method}\\s*:`),
        )
      }
    }
  })

  it('в api/ нет чтения сырых req.body/req.query/req.params', async () => {
    const files = await collectRouteFiles(apiDir)

    for (const file of files) {
      const source = await readFile(file, 'utf8')

      expect(source, `${file}: сырой ввод в обход validated context`).not.toMatch(
        /req\.(body|query|params)\b/,
      )
    }
  })
})
