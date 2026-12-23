import { prisma } from './prisma.js'
import { stripeApi } from './stripe.js'

// Each plan has ONE product and ONE current price on Stripe, created on the first
// checkout and reused by every subscriber. When the owner changes the plan's value,
// the next checkout creates a new price and archives the old one: whoever already
// subscribes stays on the old price (Stripe never changes a subscription by itself).
//
// Created at checkout (not when the owner saves the plan): editing a plan never
// depends on Stripe being up, and the demo's seed never touches Stripe.
// The idempotency keys make two checkouts at the same moment get the same
// product and price instead of creating two.

export type PlanForPrice = {
  id: string
  name: string
  description: string | null
  priceCents: number
  stripeProductId: string | null
  stripePriceId: string | null
  stripePriceCents: number | null
  establishment: { name: string }
}

/** Name of the product on Stripe (what the client sees on Checkout and on the invoice). */
export const productName = (plan: { name: string; establishment: { name: string } }) =>
  `${plan.name} · ${plan.establishment.name}`

/** The plan's current price on Stripe (creates product and price when needed). */
export async function ensurePlanPrice(plan: PlanForPrice): Promise<string> {
  const stripe = stripeApi()

  let productId = plan.stripeProductId
  if (!productId) {
    productId = (
      await stripe.createProduct(
        {
          name: productName(plan),
          ...(plan.description && { description: plan.description }),
          metadata: { planId: plan.id },
        },
        `plan-product-${plan.id}`,
      )
    ).id
    await prisma.plan.update({ where: { id: plan.id }, data: { stripeProductId: productId } })
  }

  if (plan.stripePriceId && plan.stripePriceCents === plan.priceCents) return plan.stripePriceId

  const price = await stripe.createPrice(
    {
      product: productId,
      currency: 'brl',
      unit_amount: plan.priceCents,
      recurring: { interval: 'month' },
      metadata: { planId: plan.id },
    },
    // The previous price is part of the key: going back to an old value later makes a new price
    `plan-price-${plan.id}-${plan.priceCents}-${plan.stripePriceId ?? 'primeiro'}`,
  )
  await prisma.plan.update({
    where: { id: plan.id },
    data: { stripePriceId: price.id, stripePriceCents: plan.priceCents },
  })

  if (plan.stripePriceId && plan.stripePriceId !== price.id) {
    // No new subscriptions on the old value. If it fails, nothing breaks: the app never uses it again
    await stripe.archivePrice(plan.stripePriceId).catch((error: unknown) => {
      console.error('Stripe: não foi possível arquivar o preço antigo do plano', plan.id, (error as Error).name)
    })
  }
  return price.id
}

/** The owner changed name or description: updates the product (if it exists). Never fails the save. */
export async function syncProduct(plan: Pick<PlanForPrice, 'id' | 'name' | 'description' | 'stripeProductId' | 'establishment'>) {
  if (!plan.stripeProductId) return
  try {
    // An empty string removes the description on Stripe
    await stripeApi().updateProduct(plan.stripeProductId, { name: productName(plan), description: plan.description ?? '' })
  } catch (error) {
    console.error('Stripe: não foi possível atualizar o produto do plano', plan.id, (error as Error).name)
  }
}
