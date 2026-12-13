import type { ValidatedInput } from '#/middleware/validate'
import type { AuthenticatedUser } from '#/models/user'

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
      /** Только результат Zod parsing; сырые req.body/query/params не читаются. */
      validated: ValidatedInput
    }
  }
}
