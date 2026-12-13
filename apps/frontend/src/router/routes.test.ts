import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from 'vue-router/auto-routes'

function findRouteByPath(path: string) {
  return routes.find((route) => route.path === path)
}

describe('сгенерированные маршруты (vue-router/auto-routes)', () => {
  it('не пустые и содержат страницу index.vue', () => {
    expect(Array.isArray(routes)).toBe(true)
    expect(routes.length).toBeGreaterThan(0)

    const home = findRouteByPath('/')
    expect(home).toBeDefined()
    expect(home?.name).toBe('/')
    expect(home?.component).toBeTypeOf('function')
  })

  it('содержат catch-all страницу [...path].vue', () => {
    const notFound = findRouteByPath('/:path(.*)')
    expect(notFound).toBeDefined()
    expect(notFound?.name).toBe('/[...path]')
    expect(notFound?.component).toBeTypeOf('function')
  })

  it('резолвят корень и вложенный URL в нужные страницы', () => {
    const router = createRouter({ history: createMemoryHistory(), routes })

    const home = router.resolve('/')
    expect(home.name).toBe('/')
    expect(home.path).toBe('/')

    const catalog = router.resolve('/products')
    expect(catalog.name).toBe('/products/')

    const detail = router.resolve('/products/42')
    expect(detail.name).toBe('/products/[id]')
    expect(detail.path).toBe('/products/42')
    expect(detail.params).toEqual({ id: '42' })

    const unknown = router.resolve('/some/deep/unknown/path')
    expect(unknown.name).toBe('/[...path]')
  })
})
