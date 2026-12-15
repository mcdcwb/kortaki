import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'
import { DEMO_DOMAIN, DEMO_SLUG } from './demo-accounts.js'

// Demo accounts (@kortaki.demo) use a public password: anyone can log in with
// them. So they only book, favorite, review and subscribe at the demo
// barbershop, never at a real business.

export const DEMO_ONLY_MESSAGE = 'Conta de demonstração: agende na Barbearia Demonstrativa'

export const isDemoEmail = (email: string | null) => Boolean(email?.endsWith(DEMO_DOMAIN))

/** The demo barbershop: its fictional phones and address don't open anything on the page. */
export const isDemoEstablishment = (e: { slug: string; ownerEmail: string | null }) =>
  e.slug === DEMO_SLUG && isDemoEmail(e.ownerEmail)

/** 403 when a demo account tries to use any business other than the demo one. */
export async function assertDemoCanUse(userId: string, establishmentId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (!user || !isDemoEmail(user.email)) return
  const establishment = await prisma.establishment.findUnique({
    where: { id: establishmentId },
    select: { slug: true },
  })
  if (establishment?.slug !== DEMO_SLUG) throw new HttpError(403, DEMO_ONLY_MESSAGE)
}
