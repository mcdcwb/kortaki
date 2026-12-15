import { Router } from 'express'
import { isDemoEmail } from '../demo/demo-scope.js'
import { seedDemo } from '../demo/seed-demo.js'
import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'
import { getAuthUser, requireAuth } from '../middlewares/auth.js'
import { authResponse } from './auth.js'

export const demoRouter = Router()

/** The whole demo is restored at once, so the limit is for everyone (not per account). */
const RESTORE_INTERVAL_MS = 60_000
let lastRestoreAt = 0
let restoring = false

/** Tests only: allows restoring again right away. */
export function resetDemoRestoreLimit() {
  lastRestoreAt = 0
}

/**
 * "Restaurar demonstração": runs the same code as the seed. Only for demo
 * accounts. The accounts are created again (new ids), so the answer brings a
 * new login for the same account.
 */
demoRouter.post('/restore', requireAuth, async (req, res) => {
  const me = await prisma.user.findUnique({ where: { id: getAuthUser(req).id }, select: { email: true } })
  if (!me?.email || !isDemoEmail(me.email)) {
    throw new HttpError(403, 'Só as contas de demonstração podem restaurar a demonstração')
  }
  if (restoring || Date.now() - lastRestoreAt < RESTORE_INTERVAL_MS) {
    throw new HttpError(429, 'A demonstração acabou de ser restaurada. Tente de novo em 1 minuto.')
  }

  restoring = true
  lastRestoreAt = Date.now()
  try {
    await seedDemo(prisma)
  } finally {
    restoring = false
  }

  const email = me.email
  res.json(authResponse(await prisma.user.findUniqueOrThrow({ where: { email } })))
})
