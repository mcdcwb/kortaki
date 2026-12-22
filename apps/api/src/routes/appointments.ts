import { Router } from 'express'
import type { Prisma } from '../generated/prisma/client.js'
import { z } from 'zod'
import { appointmentServicesSelect, chosenServices, serviceChoiceFields, withServiceLines } from '../lib/appointment-services.js'
import { bookingWindow, getAvailability, leastBusyFirst } from '../lib/booking.js'
import { establishmentAddressSelect, withStreetLine } from '../lib/address.js'
import { calendarPath } from '../lib/calendar.js'
import { CPF_REQUIRED_TO_BOOK } from '../lib/documents.js'
import { HttpError } from '../lib/http-error.js'
import { isOverlapViolation, prisma } from '../lib/prisma.js'
import { findCoverages } from '../lib/plans.js'
import { canStillReview } from '../lib/reviews.js'
import { isValidDate, timeToMinutes, zonedToUtc } from '../lib/timezone.js'
import { timeField } from '../lib/validation.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'
import { assertDemoCanUse, assertNotFictional } from '../demo/demo-scope.js'

/** The client's bookings: book, list and cancel. */
export const appointmentsRouter = Router()

appointmentsRouter.use(requireAuth, requireRole('CLIENT'))

const createSchema = z
  .object({
    /** null = "qualquer um" */
    professionalId: z.string().min(1).nullish(),
    date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
    time: timeField,
  })
  .extend(serviceChoiceFields)
  .transform(chosenServices)

/** What the client sees of each booking. */
const clientAppointmentSelect = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  // Each service with its price and, if covered, the plan (the client doesn't pay it at the place)
  services: appointmentServicesSelect,
  professional: { select: { id: true, name: true, avatarUrl: true } },
  establishment: {
    select: { name: true, slug: true, logoUrl: true, timezone: true, ...establishmentAddressSelect },
  },
  review: { select: { id: true, rating: true, comment: true, reply: true, repliedAt: true } },
} as const

type ClientAppointmentRow = Prisma.AppointmentGetPayload<{ select: typeof clientAppointmentSelect }>

/** Services as lines (with total and what's paid at the place), plus the .ics link ("Adicionar à agenda"). */
const toResponse = (appointment: ClientAppointmentRow) => ({
  ...withServiceLines(appointment),
  establishment: withStreetLine(appointment.establishment),
  calendarPath: calendarPath(appointment.id),
})

/** Statuses of a booking that is still going to happen. */
const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED'] as const

const HISTORY_LIMIT = 50

/**
 * "upcoming": not over yet and still active, closest first.
 * "past": already over, or cancelled/completed/no-show, most recent first.
 */
appointmentsRouter.get('/', async (req, res) => {
  const clientId = getAuthUser(req).id
  const now = new Date()

  const [upcoming, past] = await Promise.all([
    prisma.appointment.findMany({
      where: { clientId, status: { in: [...ACTIVE_STATUSES] }, endsAt: { gt: now } },
      select: clientAppointmentSelect,
      orderBy: { startsAt: 'asc' },
    }),
    prisma.appointment.findMany({
      where: {
        clientId,
        OR: [{ status: { notIn: [...ACTIVE_STATUSES] } }, { endsAt: { lte: now } }],
      },
      select: clientAppointmentSelect,
      orderBy: { startsAt: 'desc' },
      take: HISTORY_LIMIT,
    }),
  ])

  res.json({
    upcoming: upcoming.map(toResponse),
    // "Avaliar" (or editing the review) only while it can still be done
    past: past.map((appointment) => ({ ...toResponse(appointment), canReview: canStillReview(appointment, now) })),
  })
})

/**
 * "Agendar novamente" on the client's home: their latest booking that wasn't
 * cancelled (a completed one first), and what of it can still be booked:
 * services still offered and the professional, if still active and doing all
 * of them. null when the client never booked.
 */
appointmentsRouter.get('/last', async (req, res) => {
  const clientId = getAuthUser(req).id
  const select = {
    id: true,
    startsAt: true,
    status: true,
    services: {
      select: {
        service: {
          select: {
            id: true,
            name: true,
            active: true,
            // Who still does it (a service nobody active does isn't offered)
            professionals: { where: { active: true }, select: { id: true } },
          },
        },
      },
      orderBy: { position: 'asc' },
    },
    professional: { select: { id: true, name: true, avatarUrl: true } },
    establishment: { select: { name: true, slug: true, logoUrl: true, city: true, state: true, timezone: true } },
  } as const satisfies Prisma.AppointmentSelect
  const latest = { startsAt: 'desc' } as const

  const appointment =
    (await prisma.appointment.findFirst({ where: { clientId, status: 'COMPLETED' }, select, orderBy: latest })) ??
    (await prisma.appointment.findFirst({ where: { clientId, status: { not: 'CANCELLED' } }, select, orderBy: latest }))
  if (!appointment) {
    res.json({ appointment: null })
    return
  }

  const services = appointment.services.map((row) => row.service)
  const stillOffered = services.filter((s) => s.active && s.professionals.length > 0)
  const doesAll = stillOffered.every((s) => s.professionals.some((p) => p.id === appointment.professional.id))

  res.json({
    appointment: {
      id: appointment.id,
      startsAt: appointment.startsAt,
      status: appointment.status,
      services: services.map(({ id, name }) => ({ id, name })),
      professional: appointment.professional,
      establishment: appointment.establishment,
      // What the booking opens with (whatever no longer exists is left out)
      rebook: {
        serviceIds: stillOffered.map((s) => s.id),
        professionalId: stillOffered.length > 0 && doesAll ? appointment.professional.id : null,
      },
    },
  })
})

const coverageQuery = z
  .object({
    date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
    time: timeField,
  })
  .extend(serviceChoiceFields)
  .transform(chosenServices)

/** The business of the chosen services (they must all be from the same one). */
async function establishmentOf(serviceIds: string[]) {
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds } },
    select: { establishment: { select: { id: true, timezone: true } } },
  })
  if (services.length !== serviceIds.length) throw new HttpError(404, 'Serviço não encontrado')
  const { establishment } = services[0]
  if (services.some((s) => s.establishment.id !== establishment.id)) {
    throw new HttpError(400, 'Escolha serviços do mesmo estabelecimento')
  }
  return establishment
}

/**
 * Before confirming: which of these services would the client's plan cover at
 * this time? (The booking checks again when it's saved.)
 */
appointmentsRouter.get('/coverage', async (req, res) => {
  const clientId = getAuthUser(req).id
  const query = coverageQuery.parse(req.query)
  const establishment = await establishmentOf(query.serviceIds)

  const coverages = await findCoverages(prisma, {
    clientId,
    establishmentId: establishment.id,
    serviceIds: query.serviceIds,
    startsAt: zonedToUtc(query.date, query.time, establishment.timezone),
    timeZone: establishment.timezone,
  })
  const services = query.serviceIds.map((serviceId) => {
    const { coverage, limit } = coverages.get(serviceId)!
    return {
      serviceId,
      /** Covered by this plan (R$ 0,00) */
      planName: coverage?.planName ?? null,
      /** Normal price because the plan's limit for that month or week was used up */
      limitReached: limit?.per ?? null,
    }
  })
  // "coverage": the answer for a single service, as apps installed before this change read it
  const first = services[0].planName
  res.json({ services, coverage: services.length === 1 && first ? { planName: first } : null })
})

/** The client cancels their own booking, before it starts. The time becomes free again. */
appointmentsRouter.post('/:id/cancel', async (req, res) => {
  const clientId = getAuthUser(req).id

  const appointment = await prisma.appointment.findFirst({
    where: { id: req.params.id, clientId },
    select: { id: true, status: true, startsAt: true },
  })
  if (!appointment) throw new HttpError(404, 'Agendamento não encontrado')

  if (!(ACTIVE_STATUSES as readonly string[]).includes(appointment.status)) {
    throw new HttpError(400, 'Este agendamento não pode mais ser cancelado.')
  }
  if (appointment.startsAt <= new Date()) {
    throw new HttpError(400, 'Este horário já começou e não pode mais ser cancelado.')
  }

  // Every service of the booking is cancelled together (and their plan uses come back)
  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: 'CANCELLED' },
    select: clientAppointmentSelect,
  })

  res.json({ appointment: toResponse(updated) })
})

const TIME_TAKEN = new HttpError(409, 'Esse horário acabou de ser ocupado. Escolha outro.')

appointmentsRouter.post('/', async (req, res) => {
  const client = getAuthUser(req)
  const data = createSchema.parse(req.body)

  // Accounts created before the CPF existed have to inform it first ("fieldErrors.cpf" tells the screen)
  const me = await prisma.user.findUnique({ where: { id: client.id }, select: { cpf: true } })
  if (!me) throw new HttpError(401, 'Faça login para continuar')
  if (!me.cpf) {
    throw new HttpError(403, CPF_REQUIRED_TO_BOOK, { cpf: CPF_REQUIRED_TO_BOOK })
  }

  // The establishment comes from the services
  const establishment = await establishmentOf(data.serviceIds)
  // A fictional business first: its message is the right one even for a demo account
  await assertNotFictional(establishment.id)
  await assertDemoCanUse(client.id, establishment.id)

  const now = new Date()
  const { today, lastDay } = bookingWindow(establishment.timezone, now)
  if (data.date < today.date || (data.date === today.date && timeToMinutes(data.time) <= today.minutes)) {
    throw new HttpError(400, 'Esse horário já passou. Escolha outro.')
  }
  if (data.date > lastDay) {
    throw new HttpError(400, 'Escolha um dia dentro dos próximos 30 dias.')
  }

  // Calculate again here: never trust that the time shown on the phone is still free
  const { services, durationMinutes, slots, busyByProfessional } = await getAvailability({
    establishment,
    serviceIds: data.serviceIds,
    professionalId: data.professionalId ?? null,
    date: data.date,
    now,
  })
  const slot = slots.find((s) => s.time === data.time)
  if (!slot) throw TIME_TAKEN

  // "Qualquer um": whoever has the fewest bookings that day, to share the work
  const professionalId = leastBusyFirst(slot.professionalIds, (id) => busyByProfessional.get(id)!.length)[0]

  const startsAt = zonedToUtc(data.date, data.time, establishment.timezone)
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000)

  try {
    const appointment = await prisma.$transaction(async (tx) => {
      // The client's plan covers a service? Then it's used automatically (one use each).
      // "lock": two bookings at the same moment can't both take the last use.
      const coverages = await findCoverages(
        tx,
        {
          clientId: client.id,
          establishmentId: establishment.id,
          serviceIds: services.map((s) => s.id),
          startsAt,
          timeZone: establishment.timezone,
        },
        { lock: true },
      )
      return tx.appointment.create({
        data: {
          establishmentId: establishment.id,
          clientId: client.id,
          professionalId,
          startsAt,
          endsAt,
          // No approval screen for the owner yet, so it is confirmed right away
          status: 'CONFIRMED',
          // In the business's list order; each price frozen at booking time
          services: {
            create: services.map((service, i) => ({
              serviceId: service.id,
              position: i + 1,
              priceCents: service.priceCents,
              subscriptionId: coverages.get(service.id)?.coverage?.subscriptionId ?? null,
            })),
          },
        },
        select: clientAppointmentSelect,
      })
    })

    res.status(201).json({ appointment: toResponse(appointment) })
  } catch (error) {
    // Someone else booked the same time a moment ago (the database blocks it)
    if (isOverlapViolation(error)) throw TIME_TAKEN
    throw error
  }
})
