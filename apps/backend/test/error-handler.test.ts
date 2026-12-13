import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { AppError } from '#/lib/app-error'
import { errorHandler } from '#/middleware/error-handler'
import { notFoundHandler } from '#/middleware/not-found'

const schema = z.object({ count: z.coerce.number().int().positive() })

function buildApp() {
  const app = express()
  app.use(express.json())

  app.post('/zod', (req, _res) => {
    schema.parse(req.body)
  })

  app.get('/app-error', () => {
    throw new AppError(409, 'CONFLICT', 'Конфликт данных', { field: 'email' })
  })

  app.get('/boom', () => {
    throw new Error('секретная внутренняя деталь')
  })

  app.get('/json', express.json(), () => {})

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

const app = buildApp()

describe('error handler', () => {
  it('ZodError → 422 VALIDATION_ERROR с деталями', async () => {
    const response = await request(app).post('/zod').send({ count: -1 })

    expect(response.status).toBe(422)
    expect(response.body.success).toBe(false)
    expect(response.body.data).toBeNull()
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect(response.body.error.details).toEqual({ count: [expect.any(String)] })
    expect(response.body.meta.requestId).toEqual(expect.any(String))
    expect(response.headers['x-request-id']).toBe(response.body.meta.requestId)
  })

  it('AppError → переданный статус, код и details', async () => {
    const response = await request(app).get('/app-error')

    expect(response.status).toBe(409)
    expect(response.body.error).toEqual({
      code: 'CONFLICT',
      message: 'Конфликт данных',
      details: { field: 'email' },
    })
  })

  it('неизвестная ошибка → 500 без утечки stack и сообщения', async () => {
    const response = await request(app).get('/boom')

    expect(response.status).toBe(500)
    expect(response.body.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Внутренняя ошибка сервера',
      details: null,
    })
    expect(JSON.stringify(response.body)).not.toContain('секретная внутренняя деталь')
    expect(JSON.stringify(response.body)).not.toContain('at ')
  })

  it('некорректный JSON → 400 INVALID_JSON', async () => {
    const response = await request(app)
      .post('/zod')
      .set('Content-Type', 'application/json')
      .send('{"count": ')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('INVALID_JSON')
  })

  it('неизвестный маршрут → 404 NOT_FOUND', async () => {
    const response = await request(app).get('/nope')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })
})
