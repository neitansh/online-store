import { describe, expect, it } from 'vitest'

import { toPublicUser } from '#/models/user'
import { toProductDto } from '#/models/product'

describe('мапперы ответов', () => {
  it('toPublicUser не содержит passwordHash', () => {
    const publicUser = toPublicUser({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'user@example.com',
      role: 'USER',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$hash',
    } as Parameters<typeof toPublicUser>[0] & { passwordHash: string })

    expect(publicUser).not.toHaveProperty('passwordHash')
    expect(JSON.stringify(publicUser)).not.toContain('argon2')
    expect(publicUser).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'user@example.com',
      role: 'USER',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('toProductDto отдаёт цену строкой с двумя знаками', () => {
    const product = toProductDto({
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Кружка',
      description: null,
      price: { toFixed: (digits: number) => (19.5).toFixed(digits) },
      imageUrl: null,
      stock: 5,
      isActive: true,
      category: 'OTHER',
      brand: null,
      tagline: null,
      specs: null,
      isFeatured: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    })

    expect(product.price).toBe('19.50')
    expect(typeof product.price).toBe('string')
  })
})
