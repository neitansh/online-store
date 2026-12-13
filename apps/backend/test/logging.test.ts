import { describe, expect, it } from 'vitest'

import { serializeError } from '#/lib/errors'
import { createLogger } from '#/lib/logger'

function captureLogger() {
  const lines: string[] = []
  const stream = {
    write(line: string): void {
      lines.push(line)
    },
  }

  return { logger: createLogger(stream), lines }
}

describe('безопасность логирования', () => {
  it('редактирует пароли, токены, cookie, authorization и DATABASE_URL', () => {
    const { logger, lines } = captureLogger()

    logger.info(
      {
        password: 'password-value',
        token: 'token-value',
        req: {
          headers: {
            authorization: 'Bearer authorization-value',
            cookie: 'session=cookie-value',
          },
        },
        DATABASE_URL: 'postgresql://user:db-password@localhost:5432/store',
      },
      'security check',
    )

    const output = lines.join('\n')

    for (const secret of [
      'password-value',
      'token-value',
      'authorization-value',
      'cookie-value',
      'db-password',
    ]) {
      expect(output).not.toContain(secret)
    }
  })

  it('не теряет диагностический stack, но вычищает секреты из сообщения', () => {
    const error = new Error('password=very-secret-token')

    const serialized = serializeError(error)

    expect(serialized['stack']).toContain('Error')
    expect(JSON.stringify(serialized)).not.toContain('very-secret-token')
  })
})
