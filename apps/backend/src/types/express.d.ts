import type { AuthenticatedUser } from '#/models/user'

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
      validated: {
        body?: unknown
        query?: unknown
        params?: unknown
      }
    }
  }
}
