import Stripe from 'stripe'
import { env } from '../env.js'

// Online payment of subscription plans, with Stripe in TEST mode (no real money).
//
// Stripe Connect with destination charges: the subscription lives in Kortakí's
// account and each charge goes to the business's connected account (lib/connect.ts),
// minus Kortakí's fee (KORTAKI_FEE_PERCENT). See docs/plano-connect.md.
//
// The client pays on Stripe's own page (Checkout): no card data passes
// through the app. Whether a plan is paid is decided ONLY by the notices
// Stripe sends to the API (webhook, routes/stripe-webhook.ts).

export const paymentsEnabled = Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET)

// Only one of the two keys: the API starts, but online payment stays off
if (!paymentsEnabled && (env.STRIPE_SECRET_KEY || env.STRIPE_WEBHOOK_SECRET) && env.NODE_ENV !== 'test') {
  console.warn(
    `Stripe: falta ${env.STRIPE_SECRET_KEY ? 'STRIPE_WEBHOOK_SECRET' : 'STRIPE_SECRET_KEY'}. ` +
      'Os planos aparecem, mas o botão "Assinar" fica desligado até as duas chaves estarem preenchidas.',
  )
}

if (paymentsEnabled && !env.STRIPE_CONNECT_WEBHOOK_SECRET && env.NODE_ENV !== 'test') {
  console.warn(
    'Stripe: falta STRIPE_CONNECT_WEBHOOK_SECRET. A situação da conta de cada estabelecimento só ' +
      'atualiza quando o dono volta do cadastro do Stripe.',
  )
}

/** The few Stripe calls the app makes. The tests replace them (setStripeApi). */
export type StripeApi = {
  createCustomer: (data: { email: string; name: string; userId: string }) => Promise<{ id: string }>
  createCheckout: (params: Stripe.Checkout.SessionCreateParams) => Promise<{ id: string; url: string | null }>
  /** Fresh data of a subscription, with the latest invoice (to pay a failed charge). */
  getSubscription: (id: string) => Promise<Stripe.Subscription>
  setCancelAtPeriodEnd: (id: string, cancel: boolean) => Promise<Stripe.Subscription>

  // ─── Connect: the businesses' accounts ───
  createAccount: (params: Stripe.AccountCreateParams, idempotencyKey: string) => Promise<{ id: string }>
  getAccount: (id: string) => Promise<Stripe.Account>
  /** Stripe's own sign-up page for the account (single use). */
  createAccountLink: (params: Stripe.AccountLinkCreateParams) => Promise<{ url: string }>
  /** Single-use link into the account's Express dashboard. */
  createLoginLink: (accountId: string) => Promise<{ url: string }>

  // ─── One product and price per plan ───
  createProduct: (params: Stripe.ProductCreateParams, idempotencyKey: string) => Promise<{ id: string }>
  updateProduct: (id: string, params: Stripe.ProductUpdateParams) => Promise<unknown>
  createPrice: (params: Stripe.PriceCreateParams, idempotencyKey: string) => Promise<{ id: string }>
  /** Archived: no new subscriptions on it; the current ones keep it. */
  archivePrice: (id: string) => Promise<unknown>
}

const client = new Stripe(env.STRIPE_SECRET_KEY ?? 'sk_test_desligado', {
  maxNetworkRetries: 2,
  appInfo: { name: 'Kortaki' },
})

const realApi: StripeApi = {
  createCustomer: ({ email, name, userId }) =>
    client.customers.create({ email, name, metadata: { userId } }),
  createCheckout: (params) => client.checkout.sessions.create(params),
  getSubscription: (id) => client.subscriptions.retrieve(id, { expand: ['latest_invoice'] }),
  setCancelAtPeriodEnd: (id, cancel) =>
    client.subscriptions.update(id, { cancel_at_period_end: cancel, expand: ['latest_invoice'] }),
  createAccount: (params, idempotencyKey) => client.accounts.create(params, { idempotencyKey }),
  getAccount: (id) => client.accounts.retrieve(id),
  createAccountLink: (params) => client.accountLinks.create(params),
  createLoginLink: (accountId) => client.accounts.createLoginLink(accountId),
  createProduct: (params, idempotencyKey) => client.products.create(params, { idempotencyKey }),
  updateProduct: (id, params) => client.products.update(id, params),
  createPrice: (params, idempotencyKey) => client.prices.create(params, { idempotencyKey }),
  archivePrice: (id) => client.prices.update(id, { active: false }),
}

let api: StripeApi = realApi

export function stripeApi(): StripeApi {
  return api
}

/** Tests only: replaces the calls to Stripe. Without argument, back to the real one. */
export function setStripeApi(fake?: StripeApi) {
  api = fake ?? realApi
}

/**
 * Checks that the notice really came from Stripe (signature) and reads it. Throws if not.
 * connect: notices about the connected accounts, from their own event destination (own secret).
 */
export function readWebhookEvent(rawBody: Buffer, signature: string | undefined, connect = false): Stripe.Event {
  const secret = connect ? env.STRIPE_CONNECT_WEBHOOK_SECRET : env.STRIPE_WEBHOOK_SECRET
  if (!secret || !signature) throw new Error('Assinatura do Stripe ausente')
  return client.webhooks.constructEvent(rawBody, signature, secret)
}

/** Tests only: a signature header as Stripe would send it. */
export function testSignature(payload: string, connect = false): string {
  const secret = connect ? env.STRIPE_CONNECT_WEBHOOK_SECRET : env.STRIPE_WEBHOOK_SECRET
  return client.webhooks.generateTestHeaderString({ payload, secret: secret ?? '' })
}
