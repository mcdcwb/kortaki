import { Router } from 'express'
import { z } from 'zod'
import { appointmentServicesSelect, withServiceLines } from '../../lib/appointment-services.js'
import { HttpError } from '../../lib/http-error.js'
import { prisma } from '../../lib/prisma.js'
import { addDays, isValidDate, nowInZone, zonedToUtc } from '../../lib/timezone.js'
import { getEstablishmentId } from '../../middlewares/owner.js'
import { createOwnerBooking } from './new-booking.js'

/** The owner's schedule: bookings of a day and their status. */
export const ownerAppointmentsRouter = Router()

const ownerAppointmentSelect = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  // Booked by the owner on the schedule (tag "Agendado pelo estabelecimento")
  bookedByOwner: true,
  client: { select: { name: true, phone: true } },
  // Each service with its price and, if covered, the plan (the client doesn't pay it at the place)
  services: appointmentServicesSelect,
  professional: { select: { id: true, name: true, avatarUrl: true } },
} as const

const dayQuery = z.object({
  date: z.string().refine(isValidDate, 'Dia inválido').optional(),
  professionalId: z.string().min(1).optional(),
})

/** Bookings that start on the day (in the establishment's time zone). No date = today. */
ownerAppointmentsRouter.get('/', async (req, res) => {
  const id = getEstablishmentId(req)
  const query = dayQuery.parse(req.query)

  const { timezone } = await prisma.establishment.findUniqueOrThrow({ where: { id }, select: { timezone: true } })
  const today = nowInZone(new Date(), timezone).date
  const date = query.date ?? today

  const appointments = await prisma.appointment.findMany({
    where: {
      establishmentId: id,
      startsAt: { gte: zonedToUtc(date, '00:00', timezone), lt: zonedToUtc(addDays(date, 1), '00:00', timezone) },
      ...(query.professionalId && { professionalId: query.professionalId }),
    },
    select: ownerAppointmentSelect,
    orderBy: { startsAt: 'asc' },
  })

  res.json({ date, today, timezone, appointments: appointments.map(withServiceLines) })
})

/** The owner books a time for a client (routes/owner/new-booking.ts). */
ownerAppointmentsRouter.post('/', createOwnerBooking)

const statusSchema = z.object({
  status: z.enum(['CANCELLED', 'COMPLETED', 'NO_SHOW'], { error: 'Situação inválida' }),
})

/**
 * The status is of the whole booking (all its services together).
 * Rules:
 * - Cancel: only an active booking that hasn't ended. It's final, because the
 *   time becomes free and another client may take it.
 * - Completed / no-show: only after the time has started. Can be switched
 *   between them in case of a mistake.
 */
ownerAppointmentsRouter.patch('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { status } = statusSchema.parse(req.body)

  const appointment = await prisma.appointment.findFirst({
    where: { id: req.params.id, establishmentId },
    select: { id: true, status: true, startsAt: true, endsAt: true, review: { select: { id: true } } },
  })
  if (!appointment) throw new HttpError(404, 'Agendamento não encontrado')

  // Otherwise switching to "não compareceu" would be a way to remove a review
  if (appointment.review && status !== 'COMPLETED') {
    throw new HttpError(400, 'Este atendimento já foi avaliado pelo cliente e não pode mais ser alterado.')
  }

  const now = new Date()

  if (appointment.status === 'CANCELLED') {
    throw new HttpError(400, 'Este agendamento foi cancelado e não pode mais ser alterado.')
  }

  if (status === 'CANCELLED') {
    if (appointment.status === 'COMPLETED' || appointment.status === 'NO_SHOW') {
      throw new HttpError(400, 'Este agendamento já foi finalizado e não pode ser cancelado.')
    }
    if (appointment.endsAt <= now) {
      throw new HttpError(400, 'Este agendamento já terminou e não pode ser cancelado.')
    }
  } else if (appointment.startsAt > now) {
    throw new HttpError(400, 'Só dá para marcar depois que o horário começar.')
  }

  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status },
    select: ownerAppointmentSelect,
  })

  res.json({ appointment: withServiceLines(updated) })
})
