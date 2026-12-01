import jwt from 'jsonwebtoken'
import { env } from '../env.js'
import type { UserRole } from '../generated/prisma/client.js'

const EXPIRES_IN = '7d'

export type AuthUser = {
  id: string
  role: UserRole
}

export function signToken(user: AuthUser): string {
  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: EXPIRES_IN,
  })
}

/** Returns the user inside the token, or null if the token is invalid or expired. */
export function verifyToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET)
    if (typeof payload === 'string' || !payload.sub) return null
    if (payload.role !== 'CLIENT' && payload.role !== 'OWNER') return null
    return { id: payload.sub, role: payload.role }
  } catch {
    return null
  }
}
