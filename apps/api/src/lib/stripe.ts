import Stripe from 'stripe'
import { env } from '../env.js'

// Online payment of subscription plans, with Stripe in TEST mode (no real money).
//
// Portfolio setup: every payment goes to ONE Stripe account (Kortakí's).
// In production each business would receive in its own account, with
// Stripe Connect (see README, "Planos e pagamento").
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

/** The few Stripe calls the app makes. The tests replace them (setStripeApi). */
export type StripeApi = {
  createCustomer: (data: { email: string; name: string; userId: string }) => Promise<{ id: string }>
  createCheckout: (params: Stripe.Checkout.SessionCreateParams) => Promise<{ id: string; url: string | null }>
  /** Fresh data of a subscription, with the latest invoice (to pay a failed charge). */
  getSubscription: (id: string) => Promise<Stripe.Subscription>
  setCancelAtPeriodEnd: (id: string, cancel: boolean) => Promise<Stripe.Subscription>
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
}

let api: StripeApi = realApi

export function stripeApi(): StripeApi {
  return api
}

/** Tests only: replaces the calls to Stripe. Without argument, back to the real one. */
export function setStripeApi(fake?: StripeApi) {
  api = fake ?? realApi
}

/** Checks that the notice really came from Stripe (signature) and reads it. Throws if not. */
export function readWebhookEvent(rawBody: Buffer, signature: string | undefined): Stripe.Event {
  if (!env.STRIPE_WEBHOOK_SECRET || !signature) throw new Error('Assinatura do Stripe ausente')
  return client.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET)
}

/** Tests only: a signature header as Stripe would send it. */
export function testSignature(payload: string): string {
  return client.webhooks.generateTestHeaderString({ payload, secret: env.STRIPE_WEBHOOK_SECRET ?? '' })
}
