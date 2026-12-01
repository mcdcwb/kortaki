import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error.js'
import { prisma } from '../../lib/prisma.js'
import { optionalText } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

export const servicesRouter = Router()

const serviceSelect = {
  id: true,
  name: true,
  description: true,
  priceCents: true,
  durationMinutes: true,
  active: true,
  _count: { select: { professionals: { where: { active: true } } } },
} as const

type ServiceRow = {
  _count: { professionals: number }
  [key: string]: unknown
}

/** Replaces Prisma's "_count" with a clearer "professionalCount". */
function toResponse({ _count, ...service }: ServiceRow) {
  return { ...service, professionalCount: _count.professionals }
}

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
})

const updateSchema = createSchema.partial().extend({
  active: z.boolean({ error: 'Valor inválido' }).optional(),
})

async function ensureOwnedService(id: string, establishmentId: string) {
  const service = await prisma.service.findFirst({
    where: { id, establishmentId },
    select: { id: true },
  })
  if (!service) throw new HttpError(404, 'Serviço não encontrado')
}

servicesRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)

  const services = await prisma.service.findMany({
    where: { establishmentId },
    select: serviceSelect,
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
  })

  res.json({ services: services.map(toResponse) })
})

servicesRouter.get('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)

  const service = await prisma.service.findFirst({
    where: { id: req.params.id, establishmentId },
    select: serviceSelect,
  })
  if (!service) throw new HttpError(404, 'Serviço não encontrado')

  res.json({ service: toResponse(service) })
})

servicesRouter.post('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const data = createSchema.parse(req.body)

  const service = await prisma.service.create({
    data: { ...data, establishmentId },
    select: serviceSelect,
  })

  res.status(201).json({ service: toResponse(service) })
})

servicesRouter.patch('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const data = updateSchema.parse(req.body)
  await ensureOwnedService(req.params.id, establishmentId)

  const service = await prisma.service.update({
    where: { id: req.params.id },
    data,
    select: serviceSelect,
  })

  res.json({ service: toResponse(service) })
})
