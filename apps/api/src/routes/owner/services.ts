import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error.js'
import { HOLDING_STATUSES, planInSentence } from '../../lib/plans.js'
import { isForeignKeyViolation, prisma } from '../../lib/prisma.js'
import { optionalText } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

export const servicesRouter = Router()

const serviceSelect = {
  id: true,
  name: true,
  description: true,
  priceCents: true,
  durationMinutes: true,
  cleanupMinutes: true,
  active: true,
  _count: { select: { professionals: { where: { active: true } } } },
  // Everyone linked, deactivated included (not deleted ones): the form keeps them when it saves
  professionals: { where: { deletedAt: null }, select: { id: true } },
} as const

type ServiceRow = {
  _count: { professionals: number }
  professionals: { id: string }[]
  [key: string]: unknown
}

/**
 * Replaces Prisma's "_count" with a clearer "professionalCount" and the
 * professionals with just their ids ("professionalIds").
 */
function toResponse({ _count, professionals, ...service }: ServiceRow) {
  return {
    ...service,
    professionalCount: _count.professionals,
    professionalIds: professionals.map((p) => p.id),
  }
}

const professionalIdsField = z
  .array(z.string({ error: 'Profissional inválido' }), { error: 'Escolha os profissionais' })
  .max(200)
  .transform((ids) => [...new Set(ids)]) // ignore repeated ids

const createSchema = z.object({
  name: z
    .string({ error: 'Informe o nome do serviço' })
    .trim()
    .min(2, 'Informe o nome do serviço')
    .max(80, 'Nome muito longo'),
  description: optionalText(300, 'A descrição pode ter no máximo 300 caracteres'),
  priceCents: z
    .number({ error: 'Informe o preço' })
    .int('Preço inválido')
    .min(0, 'O preço não pode ser negativo')
    .max(100_000_00, 'Preço muito alto'),
  durationMinutes: z
    .number({ error: 'Informe a duração' })
    .int('Duração inválida')
    .min(5, 'A duração mínima é 5 minutos')
    .max(600, 'A duração máxima é 10 horas'),
  cleanupMinutes: z
    .number({ error: 'Informe o tempo de limpeza' })
    .int('Tempo de limpeza inválido')
    .min(0, 'O tempo de limpeza não pode ser negativo')
    .max(600, 'Tempo de limpeza muito longo')
    .default(0),
  professionalIds: professionalIdsField.default([]),
})

// On edit, a field that is not sent keeps its current value
// (no default here, or a missing professionalIds would remove everyone)
const updateSchema = createSchema.partial().extend({
  cleanupMinutes: createSchema.shape.cleanupMinutes.removeDefault().optional(),
  professionalIds: professionalIdsField.optional(),
  active: z.boolean({ error: 'Valor inválido' }).optional(),
})

const CLEANUP_TOO_LONG = 'O tempo de limpeza não pode ser maior que a duração'

/** The cleanup time is part of the duration, so it can't be longer. */
function ensureCleanupFits(durationMinutes: number, cleanupMinutes: number) {
  if (cleanupMinutes > durationMinutes) {
    throw new HttpError(400, 'Confira os dados informados', { cleanupMinutes: CLEANUP_TOO_LONG })
  }
}

/** Professionals must belong to the same establishment as the service. */
async function ensureOwnedProfessionals(professionalIds: string[], establishmentId: string) {
  if (professionalIds.length === 0) return

  const count = await prisma.professional.count({
    where: { id: { in: professionalIds }, establishmentId, deletedAt: null },
  })
  if (count !== professionalIds.length) {
    throw new HttpError(400, 'Confira os dados informados', {
      professionalIds: 'Um dos profissionais escolhidos não existe',
    })
  }
}

/** A deleted service is gone for the owner: it can't be opened, edited or reactivated. */
async function ensureOwnedService(id: string, establishmentId: string) {
  const service = await prisma.service.findFirst({
    where: { id, establishmentId, deletedAt: null },
    select: { id: true, durationMinutes: true, cleanupMinutes: true },
  })
  if (!service) throw new HttpError(404, 'Serviço não encontrado')
  return service
}

servicesRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)

  const services = await prisma.service.findMany({
    where: { establishmentId, deletedAt: null },
    select: serviceSelect,
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
  })

  res.json({ services: services.map(toResponse) })
})

servicesRouter.get('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)

  const service = await prisma.service.findFirst({
    where: { id: req.params.id, establishmentId, deletedAt: null },
    select: serviceSelect,
  })
  if (!service) throw new HttpError(404, 'Serviço não encontrado')

  res.json({ service: toResponse(service) })
})

servicesRouter.post('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { professionalIds, ...data } = createSchema.parse(req.body)
  ensureCleanupFits(data.durationMinutes, data.cleanupMinutes)
  await ensureOwnedProfessionals(professionalIds, establishmentId)

  const service = await prisma.service.create({
    data: {
      ...data,
      establishmentId,
      professionals: { connect: professionalIds.map((id) => ({ id })) },
    },
    select: serviceSelect,
  })

  res.status(201).json({ service: toResponse(service) })
})

servicesRouter.patch('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { professionalIds, ...data } = updateSchema.parse(req.body)
  const current = await ensureOwnedService(req.params.id, establishmentId)
  // Also when only the duration goes down
  ensureCleanupFits(data.durationMinutes ?? current.durationMinutes, data.cleanupMinutes ?? current.cleanupMinutes)
  if (professionalIds) await ensureOwnedProfessionals(professionalIds, establishmentId)

  const service = await prisma.service.update({
    where: { id: req.params.id },
    data: {
      ...data,
      // "set" replaces the whole list with the professionals that were checked
      ...(professionalIds && { professionals: { set: professionalIds.map((id) => ({ id })) } }),
    },
    select: serviceSelect,
  })

  res.json({ service: toResponse(service) })
})

/**
 * Delete. Never used (no bookings, not in any plan): really deleted.
 * Already used: marked as deleted (and deactivated), so it leaves every list
 * but the old bookings keep its name and price. Refused while a plan that is
 * active (or still has subscribers) includes it.
 */
servicesRouter.delete('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { id } = await ensureOwnedService(req.params.id, establishmentId)

  const inPlan = await prisma.planItem.findFirst({
    where: {
      serviceId: id,
      plan: {
        deletedAt: null,
        OR: [{ active: true }, { subscriptions: { some: { status: { in: HOLDING_STATUSES } } } }],
      },
    },
    select: { plan: { select: { name: true } } },
    orderBy: { plan: { name: 'asc' } },
  })
  if (inPlan) {
    throw new HttpError(
      409,
      `Este serviço faz parte do ${planInSentence(inPlan.plan.name)}. Remova-o do plano antes de excluir.`,
    )
  }

  const [bookings, planItems] = await Promise.all([
    prisma.appointmentService.count({ where: { serviceId: id } }),
    prisma.planItem.count({ where: { serviceId: id } }),
  ])
  const markDeleted = () => prisma.service.update({ where: { id }, data: { active: false, deletedAt: new Date() } })

  if (bookings > 0 || planItems > 0) {
    await markDeleted()
  } else {
    try {
      await prisma.service.delete({ where: { id } })
    } catch (error) {
      // Booked a moment ago: keep it for the history
      if (!isForeignKeyViolation(error)) throw error
      await markDeleted()
    }
  }

  res.status(204).end()
})
