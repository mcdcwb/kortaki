import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error.js'
import { payoutAccountOf, payoutTargetSelect } from '../../lib/connect.js'
import { syncProduct } from '../../lib/plan-price.js'
import { HOLDING_STATUSES } from '../../lib/plans.js'
import { prisma } from '../../lib/prisma.js'
import { paymentsEnabled } from '../../lib/stripe.js'
import { optionalText } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

/**
 * The owner's subscription plans: create, edit, deactivate and see who subscribes.
 * Once a plan has subscribers, its services can't change anymore (the owner
 * creates a new plan and deactivates the old one). The price can: new subscribers
 * pay the new one, and whoever already subscribes keeps paying the old one on
 * Stripe until they cancel (lib/plan-price.ts).
 */
export const plansRouter = Router()

const planSelect = {
  id: true,
  name: true,
  description: true,
  priceCents: true,
  active: true,
  stripeProductId: true,
  items: {
    select: {
      serviceId: true,
      quantityPerMonth: true,
      maxPerWeek: true,
      service: { select: { name: true, deletedAt: true } },
    },
    orderBy: { service: { name: 'asc' } },
  },
  _count: { select: { subscriptions: { where: { status: { in: HOLDING_STATUSES } } } } },
} as const

type PlanRow = {
  items: {
    serviceId: string
    quantityPerMonth: number | null
    maxPerWeek: number | null
    service: { name: string; deletedAt: Date | null }
  }[]
  _count: { subscriptions: number }
  [key: string]: unknown
}

function toResponse({ items, _count, stripeProductId: _product, ...plan }: PlanRow) {
  return {
    ...plan,
    // A deleted service stays in an old plan (history); the owner removes it before reactivating
    items: items.map(({ service, ...item }) => ({
      ...item,
      serviceName: service.name,
      serviceDeleted: Boolean(service.deletedAt),
    })),
    subscriberCount: _count.subscriptions,
    /** Has subscribers: services can't change anymore (the price can; current subscribers keep theirs) */
    locked: _count.subscriptions > 0,
  }
}

const itemSchema = z
  .object({
    serviceId: z.string({ error: 'Escolha o serviço' }).min(1, 'Escolha o serviço'),
    /** null = unlimited */
    quantityPerMonth: z
      .number({ error: 'Informe a quantidade por mês' })
      .int('Quantidade inválida')
      .min(1, 'A quantidade mínima é 1 por mês')
      .max(99, 'A quantidade máxima é 99 por mês')
      .nullable(),
    /** Only for unlimited; null = no weekly limit */
    maxPerWeek: z
      .number({ error: 'Limite por semana inválido' })
      .int('Limite por semana inválido')
      .min(1, 'O limite mínimo é 1 por semana')
      .max(14, 'O limite máximo é 14 por semana')
      .nullish(),
  })
  // A monthly quantity has no weekly limit
  .transform((item) => ({ ...item, maxPerWeek: item.quantityPerMonth === null ? (item.maxPerWeek ?? null) : null }))

const itemsField = z
  .array(itemSchema, { error: 'Escolha os serviços do plano' })
  .min(1, 'Inclua pelo menos um serviço no plano')
  .max(30, 'Serviços demais')
  .refine((items) => new Set(items.map((i) => i.serviceId)).size === items.length, 'Um serviço aparece duas vezes')

const createSchema = z.object({
  name: z.string({ error: 'Informe o nome do plano' }).trim().min(2, 'Informe o nome do plano').max(60, 'Nome muito longo'),
  description: optionalText(300, 'A descrição pode ter no máximo 300 caracteres'),
  priceCents: z
    .number({ error: 'Informe o preço mensal' })
    .int('Preço inválido')
    .min(100, 'O preço mínimo é R$ 1,00')
    .max(100_000_00, 'Preço muito alto'),
  items: itemsField,
})

const updateSchema = createSchema.partial().extend({ active: z.boolean({ error: 'Valor inválido' }).optional() })

/** The services must be the owner's own. */
async function ensureOwnedServices(serviceIds: string[], establishmentId: string) {
  const count = await prisma.service.count({ where: { id: { in: serviceIds }, establishmentId, deletedAt: null } })
  if (count !== serviceIds.length) throw new HttpError(400, 'Algum serviço escolhido não existe mais', { items: 'Algum serviço escolhido não existe mais' })
}

async function findOwnedPlan(id: string, establishmentId: string) {
  const plan = await prisma.plan.findFirst({ where: { id, establishmentId, deletedAt: null }, select: planSelect })
  if (!plan) throw new HttpError(404, 'Plano não encontrado')
  return plan
}

plansRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const plans = await prisma.plan.findMany({
    where: { establishmentId, deletedAt: null },
    select: planSelect,
    orderBy: [{ active: 'desc' }, { priceCents: 'asc' }],
  })
  const establishment = await prisma.establishment.findUniqueOrThrow({
    where: { id: establishmentId },
    select: payoutTargetSelect,
  })
  // false: "Conecte sua conta para vender planos" (clients see the plans, but can't subscribe)
  const canSell = paymentsEnabled && Boolean(payoutAccountOf(establishment))
  res.json({ plans: plans.map(toResponse), canSell })
})

plansRouter.get('/:id', async (req, res) => {
  const plan = await findOwnedPlan(req.params.id, getEstablishmentId(req))
  res.json({ plan: toResponse(plan) })
})

/** Who subscribes the plan, with their situation. */
plansRouter.get('/:id/subscribers', async (req, res) => {
  const plan = await findOwnedPlan(req.params.id, getEstablishmentId(req))
  const subscriptions = await prisma.subscription.findMany({
    where: { planId: plan.id, status: { not: 'INCOMPLETE' } },
    select: {
      id: true,
      status: true,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: true,
      priceCents: true,
      createdAt: true,
      client: { select: { name: true, phone: true, avatarUrl: true } },
    },
    // In good standing first, then pending payment, then cancelled
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  })
  res.json({ subscribers: subscriptions })
})

plansRouter.post('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { items, ...data } = createSchema.parse(req.body)
  await ensureOwnedServices(items.map((i) => i.serviceId), establishmentId)

  const plan = await prisma.plan.create({
    data: { ...data, description: data.description ?? null, establishmentId, items: { create: items } },
    select: planSelect,
  })
  res.status(201).json({ plan: toResponse(plan) })
})

plansRouter.patch('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const current = await findOwnedPlan(req.params.id, establishmentId)
  const { items, ...data } = updateSchema.parse(req.body)

  if (items !== undefined && current._count.subscriptions > 0) {
    throw new HttpError(
      409,
      'Este plano já tem assinantes: os serviços não podem mudar. Crie um plano novo e desative este.',
    )
  }
  if (items) await ensureOwnedServices(items.map((i) => i.serviceId), establishmentId)
  // Reactivating with a deleted service in it: it would be offered but can't be booked
  const deletedItem = (items ? [] : current.items).find((i) => i.service.deletedAt)
  if (data.active === true && deletedItem) {
    throw new HttpError(409, `O serviço ${deletedItem.service.name} foi excluído. Tire-o do plano antes de reativar.`)
  }

  const plan = await prisma.plan.update({
    where: { id: current.id },
    data: {
      ...data,
      // Replaces the whole list with what was sent
      ...(items && { items: { deleteMany: {}, create: items } }),
    },
    select: { ...planSelect, establishment: { select: { name: true } } },
  })

  // The product on Stripe shows the plan's name (Checkout, invoice). A new price waits for the next checkout
  const { establishment, ...updated } = plan
  if ((data.name !== undefined && data.name !== current.name) || (data.description !== undefined && data.description !== current.description)) {
    await syncProduct({ ...updated, establishment })
  }
  res.json({ plan: toResponse(updated) })
})

/**
 * Delete. Never had subscribers: really deleted. Had them (all cancelled now):
 * marked as deleted (and deactivated), so it leaves the lists but the clients'
 * history keeps its name. Refused while someone still subscribes.
 */
plansRouter.delete('/:id', async (req, res) => {
  const plan = await findOwnedPlan(req.params.id, getEstablishmentId(req))
  if (plan._count.subscriptions > 0) {
    throw new HttpError(
      409,
      'Este plano ainda tem assinantes. Desative-o para não aparecer mais; quem assina continua até cancelar.',
    )
  }

  if (await prisma.subscription.count({ where: { planId: plan.id } })) {
    await prisma.plan.update({ where: { id: plan.id }, data: { active: false, deletedAt: new Date() } })
  } else {
    await prisma.plan.delete({ where: { id: plan.id } }) // its items go with it
  }
  res.status(204).end()
})
