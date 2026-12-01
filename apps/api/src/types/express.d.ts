import type { AuthUser } from '../lib/jwt.js'

declare global {
  namespace Express {
    interface Request {
      /** Filled by requireAuth. */
      user?: AuthUser
    }
  }
}

export {}
