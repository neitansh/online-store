import { describe, expect, it } from 'vitest'

import { productionConfigProblems } from '#/config/env'

const STRONG_SECRET = 'Qm7vN2pX9rT4wY8zL1kJ6hG3fD5sA0bC'

function config(overrides: Partial<Parameters<typeof productionConfigProblems>[0]> = {}) {
  return {
    SESSION_SECRET: STRONG_SECRET,
    SESSION_COOKIE_NAME: 'online_store.sid',
    COOKIE_SECURE: true,
    TRUST_PROXY: true,
    ...overrides,
  }
}

describe('production-конфигурация: fail-fast', () => {
  it('принимает стойкий секрет и Secure-cookie', () => {
    expect(productionConfigProblems(config())).toEqual([])
  })

  it('отклоняет placeholder-секрет из примера окружения', () => {
    const problems = productionConfigProblems(
      config({ SESSION_SECRET: 'change-me-local-session-secret-at-least-32-chars' }),
    )

    expect(problems.join(' ')).toContain('placeholder')
  })

  it('отклоняет секрет с низкой энтропией', () => {
    const problems = productionConfigProblems(config({ SESSION_SECRET: 'a'.repeat(48) }))

    expect(problems.join(' ')).toContain('энтропийный')
  })

  it('отклоняет __Host- cookie без Secure', () => {
    const problems = productionConfigProblems(
      config({ SESSION_COOKIE_NAME: '__Host-online_store.sid', COOKIE_SECURE: false }),
    )

    expect(problems.join(' ')).toContain('COOKIE_SECURE')
  })

  it('отклоняет __Host- не в начале имени cookie', () => {
    const problems = productionConfigProblems(
      config({ SESSION_COOKIE_NAME: 'online_store.__Host-sid' }),
    )

    expect(problems.join(' ')).toContain('__Host-')
  })

  it('принимает __Host- cookie при Secure', () => {
    expect(
      productionConfigProblems(config({ SESSION_COOKIE_NAME: '__Host-online_store.sid' })),
    ).toEqual([])
  })
})
