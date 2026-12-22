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

// ─── Fictional businesses (the search's examples) ───
// Created by the seed with is_demo, so the search has something to show. Nobody books there,
// not even real accounts: the page points to the demo barbershop instead.

export const FICTIONAL_MESSAGE = 'Estabelecimento de demonstração: agende na Barbearia Demonstrativa'

/** A fictional business of the search (is_demo, but not the demo barbershop itself). */
export const isFictional = (e: { slug: string; isDemo: boolean }) => e.isDemo && e.slug !== DEMO_SLUG

/** 403 when booking (or subscribing) at a fictional business, whoever the account is. */
export async function assertNotFictional(establishmentId: string) {
  const establishment = await prisma.establishment.findUnique({
    where: { id: establishmentId },
    select: { slug: true, isDemo: true },
  })
  if (establishment && isFictional(establishment)) throw new HttpError(403, FICTIONAL_MESSAGE)
}
