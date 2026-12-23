import { Router } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { HttpError } from '../lib/http-error.js'
import { payoutAccountOf, payoutTargetSelect } from '../lib/connect.js'
import { ensurePlanPrice } from '../lib/plan-price.js'
import { usageOf } from '../lib/plans.js'
import { siteAddress } from '../lib/site.js'
import { prisma } from '../lib/prisma.js'
import { paymentsEnabled, stripeApi } from '../lib/stripe.js'
import { saveSubscription } from '../lib/subscription-sync.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'
import { assertDemoCanUse, assertNotFictional } from '../demo/demo-scope.js'

/** The client's plans: subscribe (Stripe Checkout), see usage and cancel. */
export const subscriptionsRouter = Router()

subscriptionsRouter.use(requireAuth, requireRole('CLIENT'))

export const SUBSCRIPTION_UNAVAILABLE = 'Assinatura indisponível no momento.'

/** Subscriptions that still matter: paid, or with a charge to pay. */
const CURRENT_STATUSES = ['ACTIVE', 'PAST_DUE'] as const

/** "Meus planos": current plan, usage this month and next charge. */
subscriptionsRouter.get('/', async (req, res) => {
  const clientId = getAuthUser(req).id
  const now = new Date()

  const subscriptions = await prisma.subscription.findMany({
    where: { clientId, status: { in: [...CURRENT_STATUSES] } },
    select: {
      id: true,
      status: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
      pendingInvoiceUrl: true,
      priceCents: true,
      createdAt: true,
      plan: {
        select: {
          id: true,
          name: true,
          priceCents: true,
          items: {
            select: { serviceId: true, quantityPerMonth: true, maxPerWeek: true, service: { select: { name: true } } },
            orderBy: { service: { name: 'asc' } },
          },
        },
      },
      establishment: { select: { name: true, slug: true, logoUrl: true, timezone: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  const result = await Promise.all(
    subscriptions.map(async ({ plan, establishment, priceCents, ...sub }) => {
      const usage = await usageOf(prisma, { ...sub, plan }, establishment.timezone, now)
      const { timezone: _timezone, ...place } = establishment
      return {
        ...sub,
        // What this client pays (the plan's price may have changed after they subscribed)
        plan: { id: plan.id, name: plan.name, priceCents },
        establishment: place,
        items: usage.map((u, i) => ({ ...u, serviceName: plan.items[i].service.name })),
      }
    }),
  )

  res.json({ subscriptions: result })
})

const checkoutSchema = z.object({
  planId: z.string({ error: 'Plano não encontrado' }).min(1, 'Plano não encontrado'),
})

/**
 * Starts subscribing: creates the payment page on Stripe and returns its
 * address. The plan only becomes active when Stripe confirms the payment (webhook).
 */
subscriptionsRouter.post('/checkout', async (req, res) => {
  if (!paymentsEnabled) throw new HttpError(503, 'O pagamento online não está disponível no momento.')
  const clientId = getAuthUser(req).id
  const { planId } = checkoutSchema.parse(req.body)

  const plan = await prisma.plan.findFirst({
    where: { id: planId, active: true },
    select: {
      id: true,
      name: true,
      description: true,
      priceCents: true,
      stripeProductId: true,
      stripePriceId: true,
      stripePriceCents: true,
      establishmentId: true,
      establishment: { select: { name: true, ...payoutTargetSelect } },
    },
  })
  if (!plan) throw new HttpError(404, 'Plano não encontrado')
  await assertNotFictional(plan.establishmentId)
  await assertDemoCanUse(clientId, plan.establishmentId)

  // The money goes to the business's own Stripe account: without an active one, no subscribing
  const destination = payoutAccountOf(plan.establishment)
  if (!destination) throw new HttpError(409, SUBSCRIPTION_UNAVAILABLE)

  // One plan per business per client
  const current = await prisma.subscription.findFirst({
    where: { clientId, establishmentId: plan.establishmentId, status: { in: [...CURRENT_STATUSES] } },
    select: { id: true },
  })
  if (current) throw new HttpError(409, 'Você já assina um plano deste estabelecimento. Veja em Perfil > Meus planos.')

  // The client's record on Stripe (created once, reused for every plan)
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: clientId },
    select: { name: true, email: true, stripeCustomerId: true },
  })
  // Only real accounts get here (a client without login can't log in)
  if (!user.email) throw new HttpError(401, 'Faça login para continuar')
  let customerId = user.stripeCustomerId
  if (!customerId) {
    customerId = (await stripeApi().createCustomer({ email: user.email, name: user.name, userId: clientId })).id
    await prisma.user.update({ where: { id: clientId }, data: { stripeCustomerId: customerId } })
  }

  // The plan's product and price on Stripe (created once, reused by every subscriber)
  const price = await ensurePlanPrice(plan)

  const site = siteAddress(req.header('origin'))
  // Who and which plan: read back when Stripe's notices arrive
  const metadata = { planId: plan.id, clientId }
  const session = await stripeApi().createCheckout({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: clientId,
    locale: 'pt-BR',
    line_items: [{ price, quantity: 1 }],
    subscription_data: {
      metadata,
      // Destination charge: each payment goes to the business's account, in its name
      on_behalf_of: destination,
      transfer_data: { destination },
      // Kortakí's share, fixed in the subscription when it's created
      ...(env.KORTAKI_FEE_PERCENT > 0 && { application_fee_percent: env.KORTAKI_FEE_PERCENT }),
    },
    metadata,
    success_url: `${site}/perfil/planos?assinatura=ok`,
    cancel_url: `${site}/${plan.establishment.slug}#planos`,
  })
  if (!session.url) throw new HttpError(502, 'Não foi possível abrir o pagamento agora. Tente novamente.')

  res.json({ url: session.url })
})

/**
 * Cancels at the end of the month already paid: until then the plan keeps
 * covering bookings, and nothing else is charged.
 */
subscriptionsRouter.post('/:id/cancel', async (req, res) => {
  const clientId = getAuthUser(req).id
  const sub = await prisma.subscription.findFirst({
    where: { id: req.params.id, clientId, status: { in: [...CURRENT_STATUSES] } },
    select: { id: true, stripeSubscriptionId: true, cancelAtPeriodEnd: true },
  })
  if (!sub) throw new HttpError(404, 'Assinatura não encontrada')

  if (!sub.cancelAtPeriodEnd) {
    if (sub.stripeSubscriptionId.startsWith('demo_')) {
      // Demo data: this subscription doesn't exist on Stripe
      await prisma.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: true } })
    } else {
      if (!paymentsEnabled) throw new HttpError(503, 'O pagamento online não está disponível no momento.')
      await saveSubscription(await stripeApi().setCancelAtPeriodEnd(sub.stripeSubscriptionId, true))
    }
  }

  res.status(204).end()
})
