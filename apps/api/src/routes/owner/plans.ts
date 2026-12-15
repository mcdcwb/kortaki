import { Router } from 'express'
import { z } from 'zod'
import type { SubscriptionStatus } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error.js'
import { prisma } from '../../lib/prisma.js'
import { optionalText } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

/**
 * The owner's subscription plans: create, edit, deactivate and see who subscribes.
 * Once a plan has subscribers, only name, description and "active" can change
 * (price and services stay as the clients paid for). To change them, the owner
 * creates a new plan and deactivates the old one.
 */
export const plansRouter = Router()

/** Subscriptions that "hold" the plan's price and services. */
const HOLDING_STATUSES: SubscriptionStatus[] = ['INCOMPLETE', 'ACTIVE', 'PAST_DUE']

const planSelect = {
  id: true,
  name: true,
  description: true,
  priceCents: true,
  active: true,
  items: {
    select: { serviceId: true, quantityPerMonth: true, maxPerWeek: true, service: { select: { name: true } } },
    orderBy: { service: { name: 'asc' } },
  },
  _count: { select: { subscriptions: { where: { status: { in: HOLDING_STATUSES } } } } },
} as const

type PlanRow = {
  items: { serviceId: string; quantityPerMonth: number | null; maxPerWeek: number | null; service: { name: string } }[]
  _count: { subscriptions: number }
  [key: string]: unknown
}

function toResponse({ items, _count, ...plan }: PlanRow) {
  return {
    ...plan,
    items: items.map(({ service, ...item }) => ({ ...item, serviceName: service.name })),
    subscriberCount: _count.subscriptions,
    /** Price and services can't change anymore */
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
  const count = await prisma.service.count({ where: { id: { in: serviceIds }, establishmentId } })
  if (count !== serviceIds.length) throw new HttpError(400, 'Algum serviço escolhido não existe mais', { items: 'Algum serviço escolhido não existe mais' })
}

async function findOwnedPlan(id: string, establishmentId: string) {
  const plan = await prisma.plan.findFirst({ where: { id, establishmentId }, select: planSelect })
  if (!plan) throw new HttpError(404, 'Plano não encontrado')
  return plan
}

plansRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const plans = await prisma.plan.findMany({
    where: { establishmentId },
    select: planSelect,
    orderBy: [{ active: 'desc' }, { priceCents: 'asc' }],
  })
  res.json({ plans: plans.map(toResponse) })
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

  const changesTerms =
    (data.priceCents !== undefined && data.priceCents !== current.priceCents) || items !== undefined
  if (changesTerms && current._count.subscriptions > 0) {
    throw new HttpError(
      409,
      'Este plano já tem assinantes: o preço e os serviços não podem mudar. Crie um plano novo e desative este.',
    )
  }
  if (items) await ensureOwnedServices(items.map((i) => i.serviceId), establishmentId)

  const plan = await prisma.plan.update({
    where: { id: current.id },
    data: {
      ...data,
      // Replaces the whole list with what was sent
      ...(items && { items: { deleteMany: {}, create: items } }),
    },
    select: planSelect,
  })
  res.json({ plan: toResponse(plan) })
})
