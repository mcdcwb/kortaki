import type Stripe from 'stripe'
import type { SubscriptionStatus } from '../generated/prisma/client.js'
import { isUniqueViolation, prisma } from './prisma.js'
import { stripeApi } from './stripe.js'

// Keeps our copy of a subscription equal to Stripe's. Always called with FRESH
// data asked to Stripe (not with what came inside the notice), so notices
// arriving late or out of order, or twice, never leave old data behind.

/** Stripe's situation -> ours. */
export function toStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'ACTIVE'
    case 'past_due':
    case 'unpaid':
    case 'paused':
      return 'PAST_DUE'
    case 'canceled':
    case 'incomplete_expired':
      return 'CANCELED'
    default:
      return 'INCOMPLETE'
  }
}

/** The paid period (in recent Stripe versions it lives in the subscription's item). */
function periodOf(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0]
  return {
    currentPeriodStart: new Date(item.current_period_start * 1000),
    currentPeriodEnd: new Date(item.current_period_end * 1000),
  }
}

/** What the client pays per month (null if Stripe didn't say). */
function priceOf(subscription: Stripe.Subscription): number | null {
  return subscription.items.data[0]?.price?.unit_amount ?? null
}

/** Page where the client pays a charge that failed (null when nothing is pending). */
function pendingInvoiceUrl(subscription: Stripe.Subscription, status: SubscriptionStatus): string | null {
  if (status !== 'PAST_DUE') return null
  const invoice = subscription.latest_invoice
  if (!invoice || typeof invoice === 'string') return null
  return invoice.status === 'open' ? (invoice.hosted_invoice_url ?? null) : null
}

/** Creates or updates our copy from Stripe's data. Ignores subscriptions not created by the app. */
export async function saveSubscription(subscription: Stripe.Subscription) {
  const status = toStatus(subscription.status)
  const data = {
    status,
    ...periodOf(subscription),
    // "cancel_at" is how Stripe's own pages mark a cancellation at the end
    cancelAtPeriodEnd: subscription.cancel_at_period_end || subscription.cancel_at !== null,
    pendingInvoiceUrl: pendingInvoiceUrl(subscription, status),
  }
  const priceCents = priceOf(subscription)

  const existing = await prisma.subscription.findUnique({
    where: { stripeSubscriptionId: subscription.id },
    select: { id: true },
  })
  if (existing) {
    return prisma.subscription.update({ where: { id: existing.id }, data: { ...data, ...(priceCents !== null && { priceCents }) } })
  }

  // First notice: who and which plan come from what the app sent to Checkout
  const { planId, clientId } = subscription.metadata
  if (!planId || !clientId) return null
  const plan = await prisma.plan.findUnique({ where: { id: planId }, select: { establishmentId: true, priceCents: true } })
  const client = await prisma.user.findUnique({ where: { id: clientId }, select: { id: true } })
  if (!plan || !client) return null

  try {
    return await prisma.subscription.create({
      data: {
        ...data,
        priceCents: priceCents ?? plan.priceCents,
        stripeSubscriptionId: subscription.id,
        planId,
        clientId,
        establishmentId: plan.establishmentId,
      },
    })
  } catch (error) {
    // Two notices at the same moment: the other one already created it
    if (!isUniqueViolation(error)) throw error
    return prisma.subscription.update({ where: { stripeSubscriptionId: subscription.id }, data })
  }
}

/** Which subscription a notice is about (null if it's not about one). */
export function subscriptionIdOf(event: Stripe.Event): string | null {
  const object = event.data.object as unknown as Record<string, unknown>
  switch (event.type) {
    case 'checkout.session.completed':
      return typeof object.subscription === 'string' ? object.subscription : null
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return typeof object.id === 'string' ? object.id : null
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const parent = object.parent as { subscription_details?: { subscription?: string | { id: string } } } | null
      const sub = parent?.subscription_details?.subscription
      return typeof sub === 'string' ? sub : (sub?.id ?? null)
    }
    default:
      return null
  }
}

/** Handles one notice from Stripe. */
export async function handleStripeEvent(event: Stripe.Event) {
  const id = subscriptionIdOf(event)
  if (!id) return
  const subscription = await saveSubscription(await stripeApi().getSubscription(id))
  if (event.type === 'invoice.paid' && subscription) {
    await savePlanPayment(event.data.object as Stripe.Invoice, subscription)
  }
}

/**
 * A paid invoice becomes a plan payment of the subscription's business (the
 * "faturamento de planos" of the owner's summary). Zero (e.g. a 100% coupon)
 * is not a payment. The same invoice arriving twice is saved only once.
 */
export async function savePlanPayment(
  invoice: Pick<Stripe.Invoice, 'id' | 'amount_paid' | 'status_transitions' | 'created'>,
  subscription: { id: string; establishmentId: string },
) {
  if (!invoice.id || !(invoice.amount_paid > 0)) return
  const paidAt = new Date((invoice.status_transitions?.paid_at ?? invoice.created) * 1000)
  await prisma.planPayment.createMany({
    data: [
      {
        establishmentId: subscription.establishmentId,
        subscriptionId: subscription.id,
        stripeInvoiceId: invoice.id,
        amountCents: invoice.amount_paid,
        paidAt,
      },
    ],
    skipDuplicates: true,
  })
}
