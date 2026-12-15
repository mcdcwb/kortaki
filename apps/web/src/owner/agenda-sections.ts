import type { OwnerAppointment } from './queries'

// The day's schedule split by what happened (or will happen), for the summary
// at the top and the sections of the list.

export type AgendaSections = {
  /** Still going to happen (or happening now), by time */
  upcoming: OwnerAppointment[]
  /** Already ended (marked "Concluído" or not marked), without no-shows */
  attended: OwnerAppointment[]
  /** Marked "Não compareceu" */
  noShows: OwnerAppointment[]
  cancelled: OwnerAppointment[]
}

export function splitAgenda(appointments: OwnerAppointment[], now: Date): AgendaSections {
  const sections: AgendaSections = { upcoming: [], attended: [], noShows: [], cancelled: [] }
  for (const a of appointments) {
    if (a.status === 'CANCELLED') sections.cancelled.push(a)
    else if (a.status === 'NO_SHOW') sections.noShows.push(a)
    else if (a.status === 'COMPLETED' || new Date(a.endsAt) <= now) sections.attended.push(a)
    else sections.upcoming.push(a)
  }
  return sections
}

export type GroupTotal = {
  count: number
  /** What is paid at the place (plan services count R$ 0,00) */
  cents: number
  /** Bookings with at least one service covered by a plan */
  byPlan: number
}

export function totalOf(appointments: OwnerAppointment[]): GroupTotal {
  return {
    count: appointments.length,
    cents: appointments.reduce((sum, a) => sum + a.payAtPlaceCents, 0),
    byPlan: appointments.filter((a) => a.services.some((s) => s.planName)).length,
  }
}

export type DayKind = 'past' | 'today' | 'future'

export const dayKind = (date: string, today: string): DayKind =>
  date < today ? 'past' : date > today ? 'future' : 'today'

/** Which numbers the summary shows: past days have nothing ahead, future days have no attended or no-shows. */
export function summaryBoxes(kind: DayKind): ('attended' | 'upcoming' | 'missed')[] {
  if (kind === 'past') return ['attended', 'missed']
  if (kind === 'future') return ['upcoming', 'missed']
  return ['attended', 'upcoming', 'missed']
}
