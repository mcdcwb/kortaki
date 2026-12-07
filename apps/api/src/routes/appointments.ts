import { Router } from 'express'
import { z } from 'zod'
import { bookingWindow, getAvailability } from '../lib/booking.js'
import { HttpError } from '../lib/http-error.js'
import { isOverlapViolation, prisma } from '../lib/prisma.js'
import { isValidDate, timeToMinutes, zonedToUtc } from '../lib/timezone.js'
import { timeField } from '../lib/validation.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'

/** The client's bookings. */
export const appointmentsRouter = Router()

appointmentsRouter.use(requireAuth, requireRole('CLIENT'))

const createSchema = z.object({
  serviceId: z.string({ error: 'Escolha o serviço' }).min(1, 'Escolha o serviço'),
  /** null = "qualquer um" */
  professionalId: z.string().min(1).nullish(),
  date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
  time: timeField,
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
    const appointment = await prisma.appointment.create({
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
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        status: true,
        priceCents: true,
        service: { select: { id: true, name: true, durationMinutes: true } },
        professional: { select: { id: true, name: true } },
      },
    })

    res.status(201).json({ appointment })
  } catch (error) {
    // Someone else booked the same time a moment ago (the database blocks it)
    if (isOverlapViolation(error)) throw TIME_TAKEN
    throw error
  }
})
