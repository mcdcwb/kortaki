import type Stripe from 'stripe'
import type { StripeApi } from '../src/lib/stripe.js'
import { testSignature } from '../src/lib/stripe.js'
import { api } from './helpers.js'

/** Stripe "de mentira": guarda as assinaturas na memória e anota o que o app pediu. */
export function createStripeFake() {
  const subscriptions = new Map<string, Stripe.Subscription>()
  const checkouts: Stripe.Checkout.SessionCreateParams[] = []
  const customers: string[] = []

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
  }

  return { api: fake, subscriptions, checkouts, customers }
}

type SubOptions = {
  id: string
  status?: Stripe.Subscription.Status
  start: Date
  end: Date
  cancelAtPeriodEnd?: boolean
  metadata?: Record<string, string>
  pendingInvoiceUrl?: string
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
      data: [{ current_period_start: o.start.getTime() / 1000, current_period_end: o.end.getTime() / 1000 }],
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
