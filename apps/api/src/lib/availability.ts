import { minutesToTime, timeToMinutes } from './timezone.js'

// Free-time calculation. Pure function (no database), so it is easy to test.
// Every time is in minutes since midnight of the day being checked
// (09:30 = 570), in the establishment's time zone.

/** Times are offered every 15 minutes: 09:00, 09:15, 09:30... */
export const SLOT_STEP_MINUTES = 15

export type DayHours = {
  opensAt: string // "09:00"
  closesAt: string // "18:00"
  breakStartsAt: string | null // "12:00"
  breakEndsAt: string | null // "13:00"
}

/** A busy period, e.g. an appointment from 10:00 to 10:30 = { start: 600, end: 630 }. */
export type Busy = { start: number; end: number }

export type AvailabilityInput = {
  /** Business hours of that day. null = closed. */
  hours: DayHours | null
  durationMinutes: number
  /** Professionals who can do the service, with what they already have booked that day. */
  professionals: { id: string; busy: Busy[] }[]
  /** Times before this are not offered (today: "now"). Leave out for future days. */
  notBefore?: number
}

export type Slot = {
  time: string // "09:30"
  /** Who is free at this time */
  professionalIds: string[]
}

/** Two periods overlap when one starts before the other ends. 10:00–10:30 and 10:30–11:00 don't. */
function overlaps(a: Busy, b: Busy): boolean {
  return a.start < b.end && b.start < a.end
}

/** Times when at least one professional can do the whole service. */
export function findFreeSlots({ hours, durationMinutes, professionals, notBefore = 0 }: AvailabilityInput): Slot[] {
  if (!hours || professionals.length === 0 || durationMinutes <= 0) return []

  const opens = timeToMinutes(hours.opensAt)
  const closes = timeToMinutes(hours.closesAt)

  // The break works like an appointment that everyone has
  const closedPeriods: Busy[] =
    hours.breakStartsAt && hours.breakEndsAt
      ? [{ start: timeToMinutes(hours.breakStartsAt), end: timeToMinutes(hours.breakEndsAt) }]
      : []

  const slots: Slot[] = []

  for (let start = opens; start + durationMinutes <= closes; start += SLOT_STEP_MINUTES) {
    if (start < notBefore) continue

    const service: Busy = { start, end: start + durationMinutes }
    if (closedPeriods.some((period) => overlaps(service, period))) continue

    const free = professionals
      .filter((pro) => !pro.busy.some((busy) => overlaps(service, busy)))
      .map((pro) => pro.id)

    if (free.length > 0) slots.push({ time: minutesToTime(start), professionalIds: free })
  }

  return slots
}
