import { describe, expect, it } from 'vitest'

import { LOGIN_PATH, isAdminRoute, isAuthPage, loginRedirect, requiresAuth, safeRedirect } from '@/router/guards'

describe('router guards', () => {
  it('закрывает auth-маршруты для гостя', () => {
    expect(requiresAuth('/cart')).toBe(true)
    expect(requiresAuth('/cart/')).toBe(true)
    expect(requiresAuth('/orders')).toBe(true)
    expect(requiresAuth('/orders/8c1f')).toBe(true)
    expect(requiresAuth('/account')).toBe(true)
    expect(requiresAuth('/admin')).toBe(true)
    expect(requiresAuth('/admin/products/create')).toBe(true)
  })

  it('оставляет публичными каталог, товары и авторизацию', () => {
    expect(requiresAuth('/')).toBe(false)
    expect(requiresAuth('/products')).toBe(false)
    expect(requiresAuth('/products/42')).toBe(false)
    expect(requiresAuth('/auth/login')).toBe(false)
    expect(requiresAuth('/cartoon')).toBe(false)
    expect(requiresAuth('/carts-history')).toBe(false)
  })

  it('распознаёт админские пути отдельно от пользовательских', () => {
    expect(isAdminRoute('/admin')).toBe(true)
    expect(isAdminRoute('/admin/users')).toBe(true)
    expect(isAdminRoute('/administrator')).toBe(false)
    expect(isAdminRoute('/orders')).toBe(false)
    expect(isAuthPage('/auth/login')).toBe(true)
    expect(isAuthPage('/auth/register')).toBe(true)
    expect(isAuthPage('/authorization')).toBe(false)
  })

  it('loginRedirect сохраняет текущий маршрут с фильтрами и страницей', () => {
    expect(loginRedirect('/products?category=GPU&page=2&q=rtx')).toEqual({
      path: LOGIN_PATH,
      query: { redirect: '/products?category=GPU&page=2&q=rtx' },
    })
  })

  it('пропускает только внутренние redirect и не открывает открытый редирект', () => {
    expect(safeRedirect('/cart')).toBe('/cart')
    expect(safeRedirect('/orders/1?x=1')).toBe('/orders/1?x=1')
    expect(safeRedirect('//evil.example.com')).toBeNull()
    expect(safeRedirect('/\\evil.example.com')).toBeNull()
    expect(safeRedirect('https://evil.example.com')).toBeNull()
    expect(safeRedirect('/auth/login')).toBeNull()
    expect(safeRedirect(undefined)).toBeNull()
    expect(safeRedirect(['/cart'])).toBeNull()
  })
})
