import type Stripe from 'stripe'
import type { StripeApi } from '../src/lib/stripe.js'
import { testSignature } from '../src/lib/stripe.js'
import { prisma } from '../src/lib/prisma.js'
import { api } from './helpers.js'

/** Stripe "de mentira": guarda as assinaturas na memória e anota o que o app pediu. */
export function createStripeFake() {
  const subscriptions = new Map<string, Stripe.Subscription>()
  const checkouts: Stripe.Checkout.SessionCreateParams[] = []
  const customers: string[] = []
  const accounts = new Map<string, Stripe.Account>()
  const accountParams: Stripe.AccountCreateParams[] = []
  const accountLinks: Stripe.AccountLinkCreateParams[] = []
  const products: { id: string; params: Stripe.ProductCreateParams }[] = []
  const productUpdates: { id: string; params: Stripe.ProductUpdateParams }[] = []
  const prices: { id: string; params: Stripe.PriceCreateParams; active: boolean }[] = []
  // Like Stripe: the same idempotency key returns what the first call created
  const idempotent = new Map<string, { id: string }>()
  const once = async (key: string, create: () => { id: string }) => {
    if (!idempotent.has(key)) idempotent.set(key, create())
    return idempotent.get(key)!
  }

  const fake: StripeApi = {
    createCustomer: async ({ userId }) => {
      customers.push(userId)
      return { id: `cus_${customers.length}` }
    },
    createCheckout: async (params) => {
      checkouts.push(params)
      return { id: `cs_test_${checkouts.length}`, url: `https://checkout.stripe.com/c/pay/cs_test_${checkouts.length}` }
    },
    getSubscription: async (id) => {
      const sub = subscriptions.get(id)
      if (!sub) throw new Error(`Assinatura ${id} não existe no Stripe falso`)
      return sub
    },
    setCancelAtPeriodEnd: async (id, cancel) => {
      const sub = { ...(await fake.getSubscription(id)), cancel_at_period_end: cancel }
      subscriptions.set(id, sub)
      return sub
    },
    createAccount: (params, key) =>
      once(key, () => {
        const id = `acct_test_${accountParams.length + 1}`
        accountParams.push(params)
        accounts.set(id, stripeAccount(id, 'pending'))
        return { id }
      }),
    getAccount: async (id) => {
      const account = accounts.get(id)
      if (!account) throw new Error(`Conta ${id} não existe no Stripe falso`)
      return account
    },
    createAccountLink: async (params) => {
      accountLinks.push(params)
      return { url: `https://connect.stripe.com/setup/e/${params.account}/${accountLinks.length}` }
    },
    createLoginLink: async (accountId) => ({ url: `https://connect.stripe.com/express/${accountId}` }),
    createProduct: (params, key) =>
      once(key, () => {
        const id = `prod_test_${products.length + 1}`
        products.push({ id, params })
        return { id }
      }),
    updateProduct: async (id, params) => {
      productUpdates.push({ id, params })
      return {}
    },
    createPrice: (params, key) =>
      once(key, () => {
        const id = `price_test_${prices.length + 1}`
        prices.push({ id, params, active: true })
        return { id }
      }),
    archivePrice: async (id) => {
      const price = prices.find((p) => p.id === id)
      if (price) price.active = false
      return {}
    },
  }

  return { api: fake, subscriptions, checkouts, customers, accounts, accountParams, accountLinks, products, productUpdates, prices }
}

/** A connected account as Stripe returns it (only what the app reads). */
export function stripeAccount(id: string, state: 'pending' | 'active' | 'restricted'): Stripe.Account {
  const active = state === 'active'
  return {
    id,
    object: 'account',
    charges_enabled: active,
    payouts_enabled: active,
    details_submitted: state !== 'pending',
    capabilities: {
      card_payments: active ? 'active' : state === 'restricted' ? 'inactive' : 'pending',
      transfers: active ? 'active' : 'pending',
    },
  } as unknown as Stripe.Account
}

/** Connects the business of this plan with an ACTIVE Stripe account (straight in the database). */
export async function connectPlanEstablishment(planId: string, accountId = `acct_ativa_${planId.slice(0, 8)}`) {
  const plan = await prisma.plan.findUniqueOrThrow({ where: { id: planId }, select: { establishmentId: true } })
  await prisma.establishment.update({
    where: { id: plan.establishmentId },
    data: { stripeAccountId: accountId, stripeAccountStatus: 'ACTIVE' },
  })
  return accountId
}

type SubOptions = {
  id: string
  status?: Stripe.Subscription.Status
  start: Date
  end: Date
  cancelAtPeriodEnd?: boolean
  metadata?: Record<string, string>
  pendingInvoiceUrl?: string
  priceCents?: number
}

/** Uma assinatura como o Stripe devolve (só os campos que o app lê). */
export function stripeSubscription(o: SubOptions): Stripe.Subscription {
  return {
    id: o.id,
    object: 'subscription',
    status: o.status ?? 'active',
    cancel_at_period_end: o.cancelAtPeriodEnd ?? false,
    cancel_at: null,
    metadata: o.metadata ?? {},
    items: {
      data: [
        {
          current_period_start: o.start.getTime() / 1000,
          current_period_end: o.end.getTime() / 1000,
          ...(o.priceCents !== undefined && { price: { unit_amount: o.priceCents } }),
        },
      ],
    },
    latest_invoice: o.pendingInvoiceUrl ? { status: 'open', hosted_invoice_url: o.pendingInvoiceUrl } : null,
  } as unknown as Stripe.Subscription
}

let eventCounter = 0

/** Manda um aviso para a API como o Stripe manda (com assinatura válida, ou outra). */
export function sendStripeEvent(type: string, object: object, signature?: string) {
  const payload = JSON.stringify({
    id: `evt_test_${++eventCounter}`,
    object: 'event',
    type,
    created: Math.floor(Date.now() / 1000),
    data: { object },
  })
  return api()
    .post('/stripe/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signature ?? testSignature(payload))
    .send(payload)
}

/** Aviso do destino "contas conectadas" (account é a conta conectada de quem é o aviso). */
export function sendConnectEvent(type: string, account: string, object: object, signature?: string) {
  const payload = JSON.stringify({
    id: `evt_test_${++eventCounter}`,
    object: 'event',
    type,
    account,
    created: Math.floor(Date.now() / 1000),
    data: { object },
  })
  return api()
    .post('/stripe/connect-webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signature ?? testSignature(payload, true))
    .send(payload)
}
