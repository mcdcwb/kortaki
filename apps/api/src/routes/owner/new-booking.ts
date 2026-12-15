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
import { bookingWindow, getAvailability, leastBusyFirst } from '../../lib/booking.js'
import { HttpError } from '../../lib/http-error.js'
import { findCoverages } from '../../lib/plans.js'
import { isOverlapViolation, isUniqueViolation, prisma } from '../../lib/prisma.js'
import { addDays, isValidDate, timeToMinutes, zonedToUtc } from '../../lib/timezone.js'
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

// ─── Free times and free professionals ───────────────────

const serviceIdsField = z.preprocess(
  (value) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value),
  z.array(z.string().min(1)).min(1, 'Escolha o serviço').max(MAX_SERVICES_PER_BOOKING),
)

type Establishment = { id: string; timezone: string }
type ServiceTime = { id: string; durationMinutes: number; cleanupMinutes: number }

async function loadServices(
  establishmentId: string,
  serviceIds: string[],
): Promise<(ServiceTime & { priceCents: number })[]> {
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds }, establishmentId, active: true },
    select: { id: true, priceCents: true, durationMinutes: true, cleanupMinutes: true },
    orderBy: serviceListOrder,
  })
  if (services.length !== serviceIds.length) throw new HttpError(404, 'Serviço não encontrado')
  return services
}

/** Active professionals who do ALL these services (only one, when professionalId is given). */
function ableProfessionals(establishmentId: string, services: { id: string }[], professionalId?: string) {
  return prisma.professional.findMany({
    where: {
      establishmentId,
      active: true,
      AND: services.map((service) => ({ services: { some: { id: service.id } } })),
      ...(professionalId && { id: professionalId }),
    },
    select: { id: true, name: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
}

/**
 * "Outro horário" (fit-in): who has nothing at that time (business hours don't
 * matter), with whoever has the fewest bookings that day first (the client's
 * "qualquer um" rule).
 */
async function freeForFitIn(
  establishment: Establishment,
  professionalIds: string[],
  date: string,
  startsAt: Date,
  endsAt: Date,
): Promise<string[]> {
  if (professionalIds.length === 0) return []
  const dayStart = zonedToUtc(date, '00:00', establishment.timezone)
  const dayEnd = zonedToUtc(addDays(date, 1), '00:00', establishment.timezone)
  const appointments = await prisma.appointment.findMany({
    where: {
      professionalId: { in: professionalIds },
      status: { not: 'CANCELLED' },
      startsAt: { lt: endsAt > dayEnd ? endsAt : dayEnd },
      endsAt: { gt: startsAt < dayStart ? startsAt : dayStart },
    },
    select: { professionalId: true, startsAt: true, endsAt: true },
  })
  const busy = new Set(
    appointments.filter((a) => a.startsAt < endsAt && a.endsAt > startsAt).map((a) => a.professionalId),
  )
  const bookingsOf = (id: string) =>
    appointments.filter((a) => a.professionalId === id && a.startsAt < dayEnd && a.endsAt > dayStart).length
  return leastBusyFirst(
    professionalIds.filter((id) => !busy.has(id)),
    bookingsOf,
  )
}

/** Free times of a day; for each one, who is free (the suggested one first). */
export const ownerAvailabilityRouter = Router()

const availabilityQuery = z.object({
  serviceIds: serviceIdsField,
  date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
  /** Leave out = "Qualquer um": the times of everyone who does all the services, together */
  professionalId: z.string().min(1).optional(),
})

ownerAvailabilityRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const query = availabilityQuery.parse(req.query)
  const establishment = await prisma.establishment.findUniqueOrThrow({
    where: { id: establishmentId },
    select: { id: true, timezone: true },
  })
  const { slots, busyByProfessional } = await getAvailability({
    establishment,
    serviceIds: query.serviceIds,
    professionalId: query.professionalId ?? null,
    date: query.date,
    now: new Date(),
  })
  res.json({
    date: query.date,
    times: slots.map((slot) => ({
      time: slot.time,
      professionalIds: leastBusyFirst(slot.professionalIds, (id) => busyByProfessional.get(id)?.length ?? 0),
    })),
  })
})

const fitInQuery = availabilityQuery.extend({ time: timeField })

/** "Outro horário" with "Qualquer um": who has nothing at that time (the suggested one first). */
ownerAvailabilityRouter.get('/fit-in', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const query = fitInQuery.parse(req.query)
  const establishment = await prisma.establishment.findUniqueOrThrow({
    where: { id: establishmentId },
    select: { id: true, timezone: true },
  })
  const services = await loadServices(establishmentId, query.serviceIds)
  const able = await ableProfessionals(establishmentId, services, query.professionalId)
  const startsAt = zonedToUtc(query.date, query.time, establishment.timezone)
  const endsAt = new Date(startsAt.getTime() + totalDuration(services) * 60_000)
  res.json({
    professionalIds: await freeForFitIn(
      establishment,
      able.map((p) => p.id),
      query.date,
      startsAt,
      endsAt,
    ),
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

const createSchema = z
  .object({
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
    /** The chosen professional. With anyProfessional, the suggested one (it may change) or none. */
    professionalId: z.string().min(1, 'Escolha o profissional').optional(),
    /** "Qualquer um": if the professional is no longer free, another free one at the same time is taken */
    anyProfessional: z.boolean().default(false),
    date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
    time: timeField,
    /** "Outro horário": any time (even outside business hours), as long as it doesn't overlap */
    custom: z.boolean().default(false),
  })
  .refine((data) => data.anyProfessional || data.professionalId, {
    message: 'Escolha o profissional',
    path: ['professionalId'],
  })

const TIME_TAKEN = new HttpError(409, 'Esse horário não está mais disponível. Escolha outro horário.')
const NO_ONE_FREE = new HttpError(409, 'Nenhum profissional livre nesse horário. Escolha outro horário.')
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

  const services = await loadServices(establishmentId, data.serviceIds)
  const any = data.anyProfessional

  // Who can do it: everyone who does all the services ("Qualquer um") or the chosen one
  const able = await ableProfessionals(establishmentId, services, any ? undefined : data.professionalId)
  if (able.length === 0) {
    if (any) throw new HttpError(400, 'Nenhum profissional faz todos os serviços escolhidos')
    const exists = await prisma.professional.findFirst({
      where: { id: data.professionalId, establishmentId, active: true },
      select: { id: true },
    })
    if (!exists) throw new HttpError(404, 'Profissional não encontrado')
    throw new HttpError(
      400,
      services.length > 1
        ? 'Esse profissional não faz todos os serviços escolhidos'
        : 'Esse profissional não faz esse serviço',
    )
  }
  const nameOf = (id: string) => able.find((p) => p.id === id)?.name ?? ''

  const startsAt = zonedToUtc(data.date, data.time, establishment.timezone)
  const endsAt = new Date(startsAt.getTime() + totalDuration(services) * 60_000)

  // Who is free at this time, checked again now (never trust what the screen showed)
  let free: string[]
  if (data.custom) {
    // Fit-in: any time, even outside business hours or already started today (who walked in),
    // but never over another booking of the same professional
    free = await freeForFitIn(
      establishment,
      able.map((p) => p.id),
      data.date,
      startsAt,
      endsAt,
    )
  } else {
    if (data.date === today.date && timeToMinutes(data.time) <= today.minutes) {
      throw new HttpError(400, 'Esse horário já passou. Escolha outro ou use "Outro horário".')
    }
    // A free time: the same rules as the client's booking
    const { slots, busyByProfessional } = await getAvailability({
      establishment,
      serviceIds: services.map((s) => s.id),
      professionalId: any ? null : able[0].id,
      date: data.date,
      now,
    })
    const slot = slots.find((s) => s.time === data.time)
    free = slot ? leastBusyFirst(slot.professionalIds, (id) => busyByProfessional.get(id)?.length ?? 0) : []
  }

  // "Qualquer um": the one picked on the screen if still free, otherwise another free one
  const preferred = any && data.professionalId && free.includes(data.professionalId) ? data.professionalId : null
  const candidates = preferred ? [preferred, ...free.filter((id) => id !== preferred)] : free
  const notFree = () => (any ? NO_ONE_FREE : data.custom ? overlaps(able[0].name) : TIME_TAKEN)
  if (candidates.length === 0) throw notFree()

  const client = await resolveClient(establishmentId, data.client)

  for (const professionalId of candidates) {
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
            professionalId,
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
      return res.status(201).json({
        appointment: {
          ...withServiceLines(appointment),
          client: { ...appointment.client, hasAccount: client.hasAccount },
        },
        // The professional picked on the screen was taken a moment ago: another free one got it
        professionalChanged: Boolean(any && data.professionalId && professionalId !== data.professionalId),
        // For the "Enviar confirmação no WhatsApp" message
        establishment: withStreetLine({ name, timezone, ...address }),
      })
    } catch (error) {
      // Someone booked the same time a moment ago (the database blocks it): with "Qualquer um", try the next one
      if (!isOverlapViolation(error)) throw error
      if (!any) throw data.custom ? overlaps(nameOf(professionalId)) : TIME_TAKEN
    }
  }
  throw NO_ONE_FREE
}
