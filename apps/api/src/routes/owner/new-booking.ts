import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client.js'
import { establishmentAddressSelect, withStreetLine } from '../../lib/address.js'
import {
  appointmentServicesSelect,
  MAX_SERVICES_PER_BOOKING,
  serviceListOrder,
  totalDuration,
  withServiceLines,
} from '../../lib/appointment-services.js'
import { bookingWindow, getAvailability } from '../../lib/booking.js'
import { HttpError } from '../../lib/http-error.js'
import { findCoverages } from '../../lib/plans.js'
import { isOverlapViolation, isUniqueViolation, prisma } from '../../lib/prisma.js'
import { isValidDate, timeToMinutes, zonedToUtc } from '../../lib/timezone.js'
import { timeField } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

// The owner books a time for a client (who called, sent a WhatsApp or just
// walked in). The client is either:
// - an account that already booked at this business (the booking goes to it,
//   and its plan covers what it covers, as always), or
// - a client WITHOUT LOGIN: only name and mobile, created by this business
//   (users.created_by_establishment_id). It never logs in, only this business
//   sees it, and it is never linked to a real account, even with the same mobile.

const MAX_SUGGESTIONS = 8

/** A client of this business: a real account that booked here, or one without login created here. */
const clientOfBusiness = (establishmentId: string): Prisma.UserWhereInput => ({
  role: 'CLIENT',
  OR: [
    { createdByEstablishmentId: establishmentId },
    { createdByEstablishmentId: null, appointments: { some: { establishmentId } } },
  ],
})

/** Suggestions while the owner types the name or the mobile. */
export const ownerClientsRouter = Router()

ownerClientsRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const search = z.string().trim().max(60).catch('').parse(req.query.busca)
  const digits = search.replace(/\D/g, '')
  if (search.length < 2) return res.json({ clients: [] })

  const clients = await prisma.user.findMany({
    where: {
      AND: [
        clientOfBusiness(establishmentId),
        {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            ...(digits.length >= 2 ? [{ phone: { contains: digits } }] : []),
          ],
        },
      ],
    },
    select: { id: true, name: true, phone: true, createdByEstablishmentId: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: MAX_SUGGESTIONS,
  })

  res.json({
    clients: clients.map(({ createdByEstablishmentId, ...c }) => ({ ...c, hasAccount: !createdByEstablishmentId })),
  })
})

const coverageQuery = z.object({
  serviceIds: z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value),
    z.array(z.string().min(1)).min(1).max(MAX_SERVICES_PER_BOOKING),
  ),
  date: z.string().refine(isValidDate, 'Dia inválido'),
  time: timeField,
})

/**
 * Before confirming: which services the plan of a client WITH an account would
 * cover at this time (R$ 0,00). The booking checks again when it's saved.
 */
ownerClientsRouter.get('/:id/coverage', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const query = coverageQuery.parse(req.query)
  const account = await prisma.user.findFirst({
    where: { id: req.params.id, createdByEstablishmentId: null, ...clientOfBusiness(establishmentId) },
    select: { id: true },
  })
  if (!account) throw new HttpError(404, 'Cliente não encontrado')
  const { timezone } = await prisma.establishment.findUniqueOrThrow({
    where: { id: establishmentId },
    select: { timezone: true },
  })

  const coverages = await findCoverages(prisma, {
    clientId: account.id,
    establishmentId,
    serviceIds: query.serviceIds,
    startsAt: zonedToUtc(query.date, query.time, timezone),
    timeZone: timezone,
  })
  res.json({
    services: query.serviceIds.map((serviceId) => {
      const found = coverages.get(serviceId)
      return {
        serviceId,
        planName: found?.coverage?.planName ?? null,
        limitReached: found?.limit?.per ?? null,
      }
    }),
  })
})

// ─── Booking ─────────────────────────────────────────────

const nameField = z
  .string({ error: 'Informe o nome' })
  .trim()
  .min(2, 'Informe o nome')
  .max(80, 'Nome muito longo')
const mobileField = z
  .string({ error: 'Informe o celular' })
  .transform((value) => value.replace(/\D/g, ''))
  .refine((value) => /^[1-9]{2}9\d{8}$/.test(value), 'Celular inválido. Informe DDD + 9 números')

const createSchema = z.object({
  client: z.discriminatedUnion(
    'type',
    [
      // Picked from the suggestions: a real account
      z.object({ type: z.literal('account'), id: z.string().min(1, 'Cliente não encontrado') }),
      // Typed (or picked) client without login: found again by the mobile, in this business only
      z.object({ type: z.literal('no-login'), name: nameField, phone: mobileField }),
    ],
    { error: 'Informe o cliente' },
  ),
  serviceIds: z
    .array(z.string().min(1, 'Serviço inválido'), { error: 'Escolha o serviço' })
    .min(1, 'Escolha o serviço')
    .max(MAX_SERVICES_PER_BOOKING, `Escolha até ${MAX_SERVICES_PER_BOOKING} serviços`)
    .refine((ids) => new Set(ids).size === ids.length, 'Serviço repetido'),
  professionalId: z.string({ error: 'Escolha o profissional' }).min(1, 'Escolha o profissional'),
  date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
  time: timeField,
  /** "Outro horário": any time (even outside business hours), as long as it doesn't overlap */
  custom: z.boolean().default(false),
})

const TIME_TAKEN = new HttpError(409, 'Esse horário não está mais disponível. Escolha outro horário.')
const overlaps = (name: string) => new HttpError(409, `Esse horário fica por cima de outro agendamento de ${name}.`)

/** The client's id: the account (only if it already booked here) or the client without login. */
async function resolveClient(establishmentId: string, client: z.infer<typeof createSchema>['client']) {
  if (client.type === 'account') {
    const account = await prisma.user.findFirst({
      where: { id: client.id, createdByEstablishmentId: null, ...clientOfBusiness(establishmentId) },
      select: { id: true },
    })
    if (!account) throw new HttpError(404, 'Cliente não encontrado')
    return { id: account.id, hasAccount: true }
  }

  const where = { createdByEstablishmentId: establishmentId, phone: client.phone }
  for (let attempt = 0; attempt < 2; attempt++) {
    const existing = await prisma.user.findFirst({ where, select: { id: true } })
    if (existing) {
      await prisma.user.update({ where: { id: existing.id }, data: { name: client.name } })
      return { id: existing.id, hasAccount: false }
    }
    try {
      const created = await prisma.user.create({
        data: { name: client.name, phone: client.phone, role: 'CLIENT', createdByEstablishmentId: establishmentId },
        select: { id: true },
      })
      return { id: created.id, hasAccount: false }
    } catch (error) {
      // Created a moment ago by another request: find it again
      if (!isUniqueViolation(error)) throw error
    }
  }
  throw new HttpError(500, 'Não foi possível salvar o cliente. Tente novamente.')
}

export const createOwnerBooking: RequestHandler = async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const data = createSchema.parse(req.body)
  const establishment = await prisma.establishment.findUniqueOrThrow({
    where: { id: establishmentId },
    select: { id: true, name: true, timezone: true, ...establishmentAddressSelect },
  })

  const now = new Date()
  const { today, lastDay } = bookingWindow(establishment.timezone, now)
  if (data.date < today.date) throw new HttpError(400, 'Esse dia já passou. Escolha outro.')
  if (data.date > lastDay) throw new HttpError(400, 'Escolha um dia dentro dos próximos 30 dias.')

  const services = await prisma.service.findMany({
    where: { id: { in: data.serviceIds }, establishmentId, active: true },
    select: { id: true, priceCents: true, durationMinutes: true, cleanupMinutes: true },
    orderBy: serviceListOrder,
  })
  if (services.length !== data.serviceIds.length) throw new HttpError(404, 'Serviço não encontrado')

  const professional = await prisma.professional.findFirst({
    where: { id: data.professionalId, establishmentId, active: true },
    select: { id: true, name: true, services: { select: { id: true } } },
  })
  if (!professional) throw new HttpError(404, 'Profissional não encontrado')
  const doesAll = services.every((s) => professional.services.some((p) => p.id === s.id))
  if (!doesAll) {
    throw new HttpError(
      400,
      services.length > 1 ? 'Esse profissional não faz todos os serviços escolhidos' : 'Esse profissional não faz esse serviço',
    )
  }

  const startsAt = zonedToUtc(data.date, data.time, establishment.timezone)
  const endsAt = new Date(startsAt.getTime() + totalDuration(services) * 60_000)

  if (data.custom) {
    // Fit-in: any time, even outside business hours or already started today (who walked in),
    // but never over another booking of the same professional
    const clash = await prisma.appointment.findFirst({
      where: {
        professionalId: professional.id,
        status: { not: 'CANCELLED' },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { id: true },
    })
    if (clash) throw overlaps(professional.name)
  } else {
    if (data.date === today.date && timeToMinutes(data.time) <= today.minutes) {
      throw new HttpError(400, 'Esse horário já passou. Escolha outro ou use "Outro horário".')
    }
    // A free time: checked again with the same rules as the client's booking
    const { slots } = await getAvailability({
      establishment,
      serviceIds: services.map((s) => s.id),
      professionalId: professional.id,
      date: data.date,
      now,
    })
    if (!slots.some((s) => s.time === data.time)) throw TIME_TAKEN
  }

  const client = await resolveClient(establishmentId, data.client)

  try {
    const appointment = await prisma.$transaction(async (tx) => {
      // A real account with a plan: the plan covers it, as when the client books (no CPF needed here)
      const coverages = client.hasAccount
        ? await findCoverages(
            tx,
            {
              clientId: client.id,
              establishmentId,
              serviceIds: services.map((s) => s.id),
              startsAt,
              timeZone: establishment.timezone,
            },
            { lock: true },
          )
        : new Map()
      return tx.appointment.create({
        data: {
          establishmentId,
          clientId: client.id,
          professionalId: professional.id,
          startsAt,
          endsAt,
          status: 'CONFIRMED',
          bookedByOwner: true,
          services: {
            create: services.map((service, i) => ({
              serviceId: service.id,
              position: i + 1,
              priceCents: service.priceCents,
              subscriptionId: coverages.get(service.id)?.coverage?.subscriptionId ?? null,
            })),
          },
        },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          status: true,
          bookedByOwner: true,
          client: { select: { name: true, phone: true } },
          professional: { select: { id: true, name: true } },
          services: appointmentServicesSelect,
        },
      })
    })

    const { name, timezone, ...address } = establishment
    res.status(201).json({
      appointment: { ...withServiceLines(appointment), client: { ...appointment.client, hasAccount: client.hasAccount } },
      // For the "Enviar confirmação no WhatsApp" message
      establishment: withStreetLine({ name, timezone, ...address }),
    })
  } catch (error) {
    // Someone booked the same time a moment ago (the database blocks it)
    if (isOverlapViolation(error)) throw data.custom ? overlaps(professional.name) : TIME_TAKEN
    throw error
  }
}
