import type Stripe from 'stripe'
import { env } from '../env.js'
import type { PaymentAccountStatus } from '../generated/prisma/client.js'
import { isDemoEstablishment, isFictional } from '../demo/demo-scope.js'
import { prisma } from './prisma.js'
import { stripeApi } from './stripe.js'

// Stripe Connect: each business receives its plans in its own Stripe account
// ("connected account", Express dashboard). Kortakí uses destination charges:
// the subscription lives in Kortakí's account and every charge is sent to the
// business's account, minus KORTAKI_FEE_PERCENT. Stripe's fee is paid by Kortakí.
// See docs/plano-connect.md.

/** What the owner sees in "Receber pagamentos". */
export type AccountState = 'NOT_CONNECTED' | 'PENDING' | 'ACTIVE'

export function accountState(e: { stripeAccountId: string | null; stripeAccountStatus: PaymentAccountStatus | null }): AccountState {
  if (!e.stripeAccountId) return 'NOT_CONNECTED'
  return e.stripeAccountStatus === 'ACTIVE' ? 'ACTIVE' : 'PENDING'
}

/**
 * Active = can take card payments and receive transfers. If Stripe restricts it
 * later (missing document, for example), it goes back to pending.
 */
export function statusOf(account: Stripe.Account): PaymentAccountStatus {
  const ready =
    account.charges_enabled &&
    account.capabilities?.card_payments === 'active' &&
    account.capabilities?.transfers === 'active'
  return ready ? 'ACTIVE' : 'PENDING'
}

/**
 * A new connected account, the same as an Express one: Stripe collects the owner's data on its
 * own pages, the owner sees the Express dashboard, and Kortakí pays Stripe's fees and losses
 * (destination charges). CPF/CNPJ are never sent from here: the owner types them at Stripe.
 */
export function newAccountParams(o: {
  email: string | null
  name: string
  pageUrl: string
  metadata: Record<string, string>
}): Stripe.AccountCreateParams {
  return {
    country: 'BR',
    ...(o.email && { email: o.email }),
    business_profile: {
      name: o.name,
      // Stripe refuses addresses on localhost
      ...(!o.pageUrl.includes('localhost') && { url: o.pageUrl }),
    },
    controller: {
      fees: { payer: 'application' },
      losses: { payments: 'application' },
      requirement_collection: 'stripe',
      stripe_dashboard: { type: 'express' },
    },
    capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
    metadata: o.metadata,
  }
}

/** Asks Stripe for fresh data of the account and saves its status. Returns the status saved. */
export async function refreshAccount(accountId: string): Promise<PaymentAccountStatus> {
  const status = statusOf(await stripeApi().getAccount(accountId))
  await prisma.establishment.updateMany({ where: { stripeAccountId: accountId }, data: { stripeAccountStatus: status } })
  return status
}

type PayoutTarget = {
  slug: string
  isDemo: boolean
  stripeAccountId: string | null
  stripeAccountStatus: PaymentAccountStatus | null
  owner: { email: string | null }
}

/** Select for payoutAccountOf. */
export const payoutTargetSelect = {
  slug: true,
  isDemo: true,
  stripeAccountId: true,
  stripeAccountStatus: true,
  owner: { select: { email: true } },
} as const

/**
 * The connected account that receives this business's plans, or null when its
 * plans can't be subscribed (not connected, pending, or a fictional business).
 * The demo barbershop uses a test account from STRIPE_DEMO_ACCOUNT_ID, so visitors
 * can try the Checkout without anyone connecting anything.
 */
export function payoutAccountOf(e: PayoutTarget): string | null {
  if (isFictional(e)) return null
  if (isDemoEstablishment({ slug: e.slug, ownerEmail: e.owner.email })) return env.STRIPE_DEMO_ACCOUNT_ID ?? null
  return e.stripeAccountStatus === 'ACTIVE' ? e.stripeAccountId : null
}

/** Which connected account a notice is about (null if none). */
function accountIdOf(event: Stripe.Event): string | null {
  if (event.account) return event.account
  const object = event.data.object as unknown as { object?: string; id?: string }
  return object.object === 'account' && object.id ? object.id : null
}

/** Handles one notice from the connected accounts' event destination. */
export async function handleConnectEvent(event: Stripe.Event) {
  const accountId = accountIdOf(event)
  if (!accountId) return

  switch (event.type) {
    case 'account.updated': {
      // Only accounts the app created (and still knows)
      const known = await prisma.establishment.count({ where: { stripeAccountId: accountId } })
      if (known) await refreshAccount(accountId)
      return
    }
    case 'account.application.deauthorized':
      // The account left Kortakí's platform: back to "Não conectado"
      await prisma.establishment.updateMany({
        where: { stripeAccountId: accountId },
        data: { stripeAccountId: null, stripeAccountStatus: null },
      })
      return
  }
}
