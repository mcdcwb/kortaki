import { serviceListOrder, totalDuration } from './appointment-services.js'
import { findFreeSlots, type Busy, type Slot } from './availability.js'
import { HttpError } from './http-error.js'
import { prisma } from './prisma.js'
import { addDays, nowInZone, weekdayOf, zonedToUtc } from './timezone.js'

/** Clients can book from today up to 30 days ahead (today counts as day 1). */
export const BOOKING_WINDOW_DAYS = 30

type Establishment = { id: string; timezone: string }

type AvailabilityParams = {
  establishment: Establishment
  /** One or more services booked together */
  serviceIds: string[]
  /** null = "qualquer um" */
  professionalId: string | null
  date: string // "2026-12-10"
  now: Date
}

/** First and last day open for booking, in the establishment's time zone. */
export function bookingWindow(timezone: string, now: Date) {
  const today = nowInZone(now, timezone)
  return { today, lastDay: addDays(today.date, BOOKING_WINDOW_DAYS - 1) }
}

/**
 * The "qualquer um" rule: whoever has the fewest bookings that day comes first,
 * to share the work (a tie keeps the order given).
 */
export function leastBusyFirst(professionalIds: string[], bookingsOf: (professionalId: string) => number): string[] {
  return [...professionalIds].sort((a, b) => bookingsOf(a) - bookingsOf(b))
}

/**
 * Loads from the database everything the calculation needs (services, business
 * hours, professionals and their bookings that day) and returns the free times.
 * Several services: only professionals who do ALL of them, for the total time.
 */
export async function getAvailability({ establishment, serviceIds, professionalId, date, now }: AvailabilityParams) {
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds }, establishmentId: establishment.id, active: true },
    select: { id: true, name: true, priceCents: true, durationMinutes: true, cleanupMinutes: true },
    orderBy: serviceListOrder,
  })
  if (services.length !== serviceIds.length) throw new HttpError(404, 'Serviço não encontrado')
  const durationMinutes = totalDuration(services)

  const professionals = await prisma.professional.findMany({
    where: {
      establishmentId: establishment.id,
      active: true,
      AND: services.map((service) => ({ services: { some: { id: service.id } } })),
      ...(professionalId && { id: professionalId }),
    },
    select: { id: true, name: true },
  })
  if (professionalId && professionals.length === 0) {
    throw new HttpError(
      404,
      services.length > 1 ? 'Esse profissional não faz todos os serviços escolhidos' : 'Profissional não encontrado',
    )
  }

  const empty = { services, durationMinutes, professionals, slots: [] as Slot[], busyByProfessional: new Map<string, Busy[]>() }

  // Outside the booking window: nothing to offer
  const { today, lastDay } = bookingWindow(establishment.timezone, now)
  if (date < today.date || date > lastDay) return empty

  const hours = await prisma.businessHour.findUnique({
    where: { establishmentId_weekday: { establishmentId: establishment.id, weekday: weekdayOf(date) } },
  })
  if (!hours || professionals.length === 0) return empty

  // Bookings of these professionals that touch this day (cancelled ones don't count)
  const dayStart = zonedToUtc(date, '00:00', establishment.timezone)
  const dayEnd = zonedToUtc(addDays(date, 1), '00:00', establishment.timezone)
  const appointments = await prisma.appointment.findMany({
    where: {
      professionalId: { in: professionals.map((p) => p.id) },
      status: { not: 'CANCELLED' },
      startsAt: { lt: dayEnd },
      endsAt: { gt: dayStart },
    },
    select: { professionalId: true, startsAt: true, endsAt: true },
  })

  const toMinutes = (d: Date) => Math.round((d.getTime() - dayStart.getTime()) / 60_000)
  const busyByProfessional = new Map<string, Busy[]>(professionals.map((p) => [p.id, []]))
  for (const a of appointments) {
    busyByProfessional.get(a.professionalId)!.push({ start: toMinutes(a.startsAt), end: toMinutes(a.endsAt) })
  }

  const slots = findFreeSlots({
    hours,
    durationMinutes,
    professionals: professionals.map((p) => ({ id: p.id, busy: busyByProfessional.get(p.id)! })),
    // Today: hide the times that have already passed
    notBefore: date === today.date ? today.minutes + 1 : 0,
  })

  return { services, durationMinutes, professionals, slots, busyByProfessional }
}
