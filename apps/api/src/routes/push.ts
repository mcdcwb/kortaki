import { Router } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { prisma } from '../lib/prisma.js'
import { isAllowedEndpoint, pushEnabled } from '../lib/push.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'

/** Devices that receive booking reminders. */
export const pushRouter = Router()

/** Public key the browser needs to turn notifications on. null = reminders are off on this server. */
pushRouter.get('/public-key', (_req, res) => {
  res.json({ publicKey: pushEnabled ? env.VAPID_PUBLIC_KEY : null })
})

const endpointField = z
  .string({ error: 'Aparelho inválido' })
  .max(1000, 'Aparelho inválido')
  .refine(isAllowedEndpoint, 'Aparelho inválido')

// What the browser's PushSubscription.toJSON() returns
const subscriptionSchema = z.object({
  endpoint: endpointField,
  keys: z.object({
    p256dh: z.string({ error: 'Aparelho inválido' }).min(1).max(200),
    auth: z.string({ error: 'Aparelho inválido' }).min(1).max(100),
  }),
})

/**
 * Saves this device for the logged-in client. The same device logging in
 * with another account moves to that account.
 */
pushRouter.put('/subscription', requireAuth, requireRole('CLIENT'), async (req, res) => {
  const userId = getAuthUser(req).id
  const { endpoint, keys } = subscriptionSchema.parse(req.body)

  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { userId, p256dh: keys.p256dh, auth: keys.auth },
  })

  res.status(204).end()
})

/** This device stops receiving reminders. Removing one that isn't there is not an error. */
pushRouter.delete('/subscription', requireAuth, async (req, res) => {
  const userId = getAuthUser(req).id
  const { endpoint } = z.object({ endpoint: z.string({ error: 'Aparelho inválido' }).max(1000) }).parse(req.body)

  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })

  res.status(204).end()
})
