import type { Request, RequestHandler } from 'express'
import type { UserRole } from '../generated/prisma/client.js'
import { HttpError } from '../lib/http-error.js'
import { verifyToken, type AuthUser } from '../lib/jwt.js'

/** Requires a valid "Authorization: Bearer <token>" header. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null

  const user = token ? verifyToken(token) : null
  if (!user) {
    throw new HttpError(401, 'Faça login para continuar')
  }

  req.user = user
  next()
}

/** Must come after requireAuth. Lets only the given user types through. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new HttpError(403, 'Você não tem permissão para acessar isso')
    }
    next()
  }
}

/** The logged-in user, for routes protected by requireAuth. */
export function getAuthUser(req: Request): AuthUser {
  if (!req.user) throw new HttpError(401, 'Faça login para continuar')
  return req.user
}
