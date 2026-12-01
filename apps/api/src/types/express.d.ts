import type { AuthUser } from '../lib/jwt.js'

declare global {
  namespace Express {
    interface Request {
      /** Filled by requireAuth. */
      user?: AuthUser
      /** Filled by loadOwnerEstablishment: the logged-in owner's establishment. */
      establishmentId?: string
    }
  }
}

export {}
