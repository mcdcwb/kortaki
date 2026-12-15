import { Router } from 'express'
import { z } from 'zod'
import { bookingWindow, getAvailability } from '../lib/booking.js'
import { calendarPath } from '../lib/calendar.js'
import { HttpError } from '../lib/http-error.js'
import { isOverlapViolation, prisma } from '../lib/prisma.js'
import { findCoverage } from '../lib/plans.js'
import { canStillReview } from '../lib/reviews.js'
import { isValidDate, timeToMinutes, zonedToUtc } from '../lib/timezone.js'
import { timeField } from '../lib/validation.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'

/** The client's bookings: book, list and cancel. */
export const appointmentsRouter = Router()

appointmentsRouter.use(requireAuth, requireRole('CLIENT'))

const createSchema = z.object({
  serviceId: z.string({ error: 'Escolha o serviço' }).min(1, 'Escolha o serviço'),
  /** null = "qualquer um" */
  professionalId: z.string().min(1).nullish(),
  date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
  time: timeField,
})

/** What the client sees of each booking. */
const clientAppointmentSelect = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  priceCents: true,
  service: { select: { id: true, name: true, durationMinutes: true } },
  professional: { select: { id: true, name: true, avatarUrl: true } },
  establishment: {
    select: { name: true, slug: true, logoUrl: true, address: true, city: true, state: true, timezone: true },
  },
  review: { select: { id: true, rating: true, comment: true, reply: true, repliedAt: true } },
  // Covered by a plan: the client doesn't pay at the place
  subscription: { select: { plan: { select: { name: true } } } },
} as const

/** Adds the link of the .ics file ("Adicionar à agenda"). */
const withCalendar = <T extends { id: string }>(appointment: T) => ({
  ...appointment,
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
    upcoming: upcoming.map(withCalendar),
    // "Avaliar" (or editing the review) only while it can still be done
    past: past.map((appointment) => ({ ...appointment, canReview: canStillReview(appointment, now) })),
  })
})

/** Places where the client has booked, most recently used first, without repeats. */
appointmentsRouter.get('/recent-establishments', async (req, res) => {
  const clientId = getAuthUser(req).id

  const groups = await prisma.appointment.groupBy({
    by: ['establishmentId'],
    where: { clientId },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: 'desc' } },
    take: 20,
  })

  const establishments = await prisma.establishment.findMany({
    where: { id: { in: groups.map((g) => g.establishmentId) } },
    select: { id: true, name: true, slug: true, logoUrl: true, city: true, state: true },
  })

  // Keep the order of "most recently used"
  const ordered = groups.flatMap((g) => {
    const found = establishments.find((e) => e.id === g.establishmentId)
    if (!found) return []
    const { id: _id, ...establishment } = found
    return [{ ...establishment, lastBookedAt: g._max.createdAt }]
  })

  res.json({ establishments: ordered })
})

const coverageQuery = z.object({
  serviceId: z.string({ error: 'Escolha o serviço' }).min(1, 'Escolha o serviço'),
  date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
  time: timeField,
})

/**
 * Before confirming: would the client's plan cover this service at this time?
 * (The booking checks again when it's saved.)
 */
appointmentsRouter.get('/coverage', async (req, res) => {
  const clientId = getAuthUser(req).id
  const query = coverageQuery.parse(req.query)

  const service = await prisma.service.findUnique({
    where: { id: query.serviceId },
    select: { id: true, establishment: { select: { id: true, timezone: true } } },
  })
  if (!service) throw new HttpError(404, 'Serviço não encontrado')

  const coverage = await findCoverage(prisma, {
    clientId,
    establishmentId: service.establishment.id,
    serviceId: service.id,
    startsAt: zonedToUtc(query.date, query.time, service.establishment.timezone),
    timeZone: service.establishment.timezone,
  })
  res.json({ coverage: coverage && { planName: coverage.planName } })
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

  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: 'CANCELLED' },
    select: clientAppointmentSelect,
  })

  res.json({ appointment: updated })
})

const TIME_TAKEN = new HttpError(409, 'Esse horário acabou de ser ocupado. Escolha outro.')

appointmentsRouter.post('/', async (req, res) => {
  const client = getAuthUser(req)
  const data = createSchema.parse(req.body)

  // The establishment comes from the service
  const serviceOwner = await prisma.service.findUnique({
    where: { id: data.serviceId },
    select: { establishment: { select: { id: true, timezone: true } } },
  })
  if (!serviceOwner) throw new HttpError(404, 'Serviço não encontrado')
  const { establishment } = serviceOwner

  const now = new Date()
  const { today, lastDay } = bookingWindow(establishment.timezone, now)
  if (data.date < today.date || (data.date === today.date && timeToMinutes(data.time) <= today.minutes)) {
    throw new HttpError(400, 'Esse horário já passou. Escolha outro.')
  }
  if (data.date > lastDay) {
    throw new HttpError(400, 'Escolha um dia dentro dos próximos 30 dias.')
  }

  // Calculate again here: never trust that the time shown on the phone is still free
  const { service, slots, busyByProfessional } = await getAvailability({
    establishment,
    serviceId: data.serviceId,
    professionalId: data.professionalId ?? null,
    date: data.date,
    now,
  })
  const slot = slots.find((s) => s.time === data.time)
  if (!slot) throw TIME_TAKEN

  // "Qualquer um": whoever has the fewest bookings that day, to share the work
  const professionalId = [...slot.professionalIds].sort(
    (a, b) => busyByProfessional.get(a)!.length - busyByProfessional.get(b)!.length,
  )[0]

  const startsAt = zonedToUtc(data.date, data.time, establishment.timezone)
  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000)

  try {
    const appointment = await prisma.$transaction(async (tx) => {
      // The client's plan covers it? Then it's used automatically (counts one use).
      // "lock": two bookings at the same moment can't both take the last use.
      const coverage = await findCoverage(
        tx,
        { clientId: client.id, establishmentId: establishment.id, serviceId: service.id, startsAt, timeZone: establishment.timezone },
        { lock: true },
      )
      return tx.appointment.create({
        data: {
          establishmentId: establishment.id,
          clientId: client.id,
          serviceId: service.id,
          professionalId,
          startsAt,
          endsAt,
          // No approval screen for the owner yet, so it is confirmed right away
          status: 'CONFIRMED',
          priceCents: service.priceCents, // price frozen at booking time
          subscriptionId: coverage?.subscriptionId ?? null,
        },
        select: clientAppointmentSelect,
      })
    })

    res.status(201).json({ appointment: withCalendar(appointment) })
  } catch (error) {
    // Someone else booked the same time a moment ago (the database blocks it)
    if (isOverlapViolation(error)) throw TIME_TAKEN
    throw error
  }
})
