import type { AppointmentStatus } from '../generated/prisma/client.js'
import { addDays, nowInZone, weekdayOf, zonedToUtc } from './timezone.js'

// "Resumo" of the owner: results of a period, compared with the period before.
//
// Rules:
// - Attended = a booking that already ENDED and was not cancelled nor marked
//   "Não compareceu" (completed or never marked, both count).
// - Each service keeps the price of the day it was booked (appointment_services).
//   A service covered by a plan counts as done, but is worth R$ 0,00: the
//   plan's money comes from the plan payments (plan_payments) of the period.
// - A booking with several services is ONE attendance; in "Serviços mais
//   feitos" each service counts on its own.

export const PERIODS = ['today', 'week', 'month', 'last-month', 'custom'] as const
export type PeriodKey = (typeof PERIODS)[number]

/** The longest custom period, in days. */
export const MAX_CUSTOM_DAYS = 366
/** Longer than this (about 2 months), the chart groups by month instead of by day. */
const MAX_DAYS_BY_DAY = 62

/** Local dates, both included. */
export type DateRange = { from: string; to: string }

export type ResolvedPeriod = {
  range: DateRange
  previous: DateRange
  /** "em relação à semana passada" */
  comparison: string
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1

const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`
const lastOfMonth = (date: string) => addDays(firstOfMonth(addDays(firstOfMonth(date), 31)), -1)
const previousMonth = (date: string) => firstOfMonth(addDays(firstOfMonth(date), -1))

/** The dates of a period and of the one before it (same size, right before). */
export function resolvePeriod(key: PeriodKey, today: string, custom?: DateRange): ResolvedPeriod {
  switch (key) {
    case 'today':
      return { range: { from: today, to: today }, previous: day(addDays(today, -1)), comparison: 'em relação a ontem' }
    case 'week': {
      // Monday to Sunday
      const monday = addDays(today, -((weekdayOf(today) + 6) % 7))
      return {
        range: { from: monday, to: addDays(monday, 6) },
        previous: { from: addDays(monday, -7), to: addDays(monday, -1) },
        comparison: 'em relação à semana passada',
      }
    }
    case 'month': {
      const before = previousMonth(today)
      return {
        range: { from: firstOfMonth(today), to: lastOfMonth(today) },
        previous: { from: before, to: lastOfMonth(before) },
        comparison: 'em relação ao mês passado',
      }
    }
    case 'last-month': {
      const last = previousMonth(today)
      const before = previousMonth(last)
      return {
        range: { from: last, to: lastOfMonth(last) },
        previous: { from: before, to: lastOfMonth(before) },
        comparison: 'em relação ao mês retrasado',
      }
    }
    case 'custom': {
      if (!custom) throw new Error('custom period without dates')
      const size = daysBetween(custom.from, custom.to)
      return {
        range: custom,
        previous: { from: addDays(custom.from, -size), to: addDays(custom.from, -1) },
        comparison: size === 1 ? 'em relação ao dia anterior' : `em relação aos ${size} dias anteriores`,
      }
    }
  }
}

const day = (date: string): DateRange => ({ from: date, to: date })

export type ReportAppointment = {
  status: AppointmentStatus
  startsAt: Date
  endsAt: Date
  professionalId: string
  services: { serviceId: string; priceCents: number; subscriptionId: string | null }[]
}

export type ReportPayment = { amountCents: number; paidAt: Date }

/** A period as exact moments: [start, end). "cutoff" = up to when it counts. */
type Window = { start: Date; end: Date; cutoff: Date }

export function windowOf(range: DateRange, timeZone: string): { start: Date; end: Date } {
  return { start: zonedToUtc(range.from, '00:00', timeZone), end: zonedToUtc(addDays(range.to, 1), '00:00', timeZone) }
}

const isAttended = (a: ReportAppointment, cutoff: Date) =>
  a.status !== 'CANCELLED' && a.status !== 'NO_SHOW' && a.endsAt <= cutoff

/** What the client pays at the place: services not covered by a plan. */
const payAtPlace = (a: ReportAppointment) => a.services.reduce((sum, s) => sum + (s.subscriptionId ? 0 : s.priceCents), 0)

export type Totals = {
  totalCents: number
  servicesCents: number
  plansCents: number
  attended: number
  /** Attendances with something paid at the place (the ticket's divisor) */
  paidAttended: number
  averageTicketCents: number | null
  cancelled: number
  noShows: number
}

/** The numbers of the cards, for one window. */
export function totalsOf(appointments: ReportAppointment[], payments: ReportPayment[], w: Window): Totals {
  const inside = appointments.filter((a) => a.startsAt >= w.start && a.startsAt < w.end && a.startsAt < w.cutoff)
  const attended = inside.filter((a) => isAttended(a, w.cutoff))
  const servicesCents = attended.reduce((sum, a) => sum + payAtPlace(a), 0)
  const paidAttended = attended.filter((a) => payAtPlace(a) > 0).length
  const plansCents = payments
    .filter((p) => p.paidAt >= w.start && p.paidAt < w.end && p.paidAt < w.cutoff)
    .reduce((sum, p) => sum + p.amountCents, 0)

  return {
    totalCents: servicesCents + plansCents,
    servicesCents,
    plansCents,
    attended: attended.length,
    paidAttended,
    averageTicketCents: paidAttended ? Math.round(servicesCents / paidAttended) : null,
    cancelled: inside.filter((a) => a.status === 'CANCELLED').length,
    noShows: inside.filter((a) => a.status === 'NO_SHOW').length,
  }
}

/** % of change; null when there is nothing to compare with (zero before). */
export function changePercent(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

type Named = { id: string; name: string }

export type ReportInput = {
  key: PeriodKey
  custom?: DateRange
  now: Date
  timeZone: string
  appointments: ReportAppointment[]
  payments: ReportPayment[]
  services: Named[]
  professionals: (Named & { active: boolean })[]
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** Everything the "Resumo" screen shows. */
export function buildReport(input: ReportInput) {
  const { now, timeZone, appointments, payments } = input
  const today = nowInZone(now, timeZone).date
  const period = resolvePeriod(input.key, today, input.custom)

  const current = windowOf(period.range, timeZone)
  const before = windowOf(period.previous, timeZone)
  // Compare the same stretch of time: "this week so far" with "last week up to the same moment"
  const elapsed = Math.min(now.getTime(), current.end.getTime()) - current.start.getTime()
  const currentWindow: Window = { ...current, cutoff: now }
  const previousWindow: Window = {
    ...before,
    cutoff: new Date(Math.min(before.end.getTime(), before.start.getTime() + Math.max(0, elapsed))),
  }

  const totals = totalsOf(appointments, payments, currentWindow)
  const previous = totalsOf(appointments, payments, previousWindow)
  const changes = Object.fromEntries(
    (Object.keys(totals) as (keyof Totals)[]).map((k) => [k, changePercent(totals[k], previous[k])]),
  ) as Record<keyof Totals, number | null>

  // Forecast: bookings of the period that haven't ended yet (not cancelled). Not in the total.
  const unfinished = current.end > now
  const upcoming = appointments.filter(
    (a) =>
      a.startsAt >= current.start &&
      a.startsAt < current.end &&
      a.endsAt > now &&
      a.status !== 'CANCELLED' &&
      a.status !== 'NO_SHOW',
  )
  const forecast = unfinished
    ? { servicesCents: upcoming.reduce((sum, a) => sum + payAtPlace(a), 0), appointments: upcoming.length }
    : null

  const attended = appointments.filter(
    (a) => a.startsAt >= current.start && a.startsAt < current.end && isAttended(a, now),
  )
  const paymentsIn = payments.filter((p) => p.paidAt >= current.start && p.paidAt < current.end && p.paidAt < now)
  const local = (at: Date) => nowInZone(at, timeZone)

  // ─── Revenue over time (until today) ───
  const lastDay = period.range.to < today ? period.range.to : today
  const byMonth = daysBetween(period.range.from, period.range.to) > MAX_DAYS_BY_DAY
  const bucketOf = (date: string) => (byMonth ? date.slice(0, 7) : date)
  const buckets = new Map<string, { servicesCents: number; plansCents: number }>()
  for (let d = period.range.from; d <= lastDay; d = addDays(d, 1)) {
    if (!buckets.has(bucketOf(d))) buckets.set(bucketOf(d), { servicesCents: 0, plansCents: 0 })
  }
  for (const a of attended) {
    const bucket = buckets.get(bucketOf(local(a.startsAt).date))
    if (bucket) bucket.servicesCents += payAtPlace(a)
  }
  for (const p of paymentsIn) {
    const bucket = buckets.get(bucketOf(local(p.paidAt).date))
    if (bucket) bucket.plansCents += p.amountCents
  }

  // ─── Most done services (each service on its own) ───
  const serviceName = new Map(input.services.map((s) => [s.id, s.name]))
  const services = new Map<string, { count: number; coveredByPlan: number; revenueCents: number }>()
  for (const a of attended) {
    for (const s of a.services) {
      const row = services.get(s.serviceId) ?? { count: 0, coveredByPlan: 0, revenueCents: 0 }
      row.count++
      if (s.subscriptionId) row.coveredByPlan++
      else row.revenueCents += s.priceCents
      services.set(s.serviceId, row)
    }
  }

  // ─── By professional (plans are paid to the business, not to a professional) ───
  const professionals = new Map(
    input.professionals.filter((p) => p.active).map((p) => [p.id, { attended: 0, revenueCents: 0 }]),
  )
  for (const a of attended) {
    const row = professionals.get(a.professionalId) ?? { attended: 0, revenueCents: 0 }
    row.attended++
    row.revenueCents += payAtPlace(a)
    professionals.set(a.professionalId, row)
  }
  const professionalName = new Map(input.professionals.map((p) => [p.id, p.name]))

  // ─── Busiest hours and weekdays ───
  const hours = new Map<number, number>()
  const weekdays = [0, 0, 0, 0, 0, 0, 0]
  for (const a of attended) {
    const { date, minutes } = local(a.startsAt)
    const hour = Math.floor(minutes / 60)
    hours.set(hour, (hours.get(hour) ?? 0) + 1)
    weekdays[weekdayOf(date)]++
  }
  const hourList = [...hours.keys()].sort((a, b) => a - b)
  const byHour = hourList.length
    ? Array.from({ length: hourList.at(-1)! - hourList[0] + 1 }, (_, i) => {
        const hour = hourList[0] + i
        return { hour, attended: hours.get(hour) ?? 0 }
      })
    : []

  return {
    period: { key: input.key, ...period.range, comparison: period.comparison, previous: period.previous },
    totals,
    previous,
    changes,
    forecast,
    chart: {
      groupBy: byMonth ? ('month' as const) : ('day' as const),
      points: [...buckets].map(([date, v]) => ({ date, ...v, totalCents: v.servicesCents + v.plansCents })),
    },
    services: [...services]
      .map(([id, row]) => ({ id, name: serviceName.get(id) ?? 'Serviço removido', ...row }))
      .sort((a, b) => b.count - a.count || b.revenueCents - a.revenueCents || a.name.localeCompare(b.name, 'pt-BR')),
    professionals: [...professionals]
      .map(([id, row]) => ({ id, name: professionalName.get(id) ?? 'Profissional removido', ...row }))
      .sort((a, b) => b.revenueCents - a.revenueCents || b.attended - a.attended || a.name.localeCompare(b.name, 'pt-BR')),
    busiest: {
      byHour,
      // Monday first (like the rest of the app's weeks)
      byWeekday: [1, 2, 3, 4, 5, 6, 0].map((weekday) => ({
        weekday,
        label: WEEKDAYS[weekday],
        attended: weekdays[weekday],
      })),
    },
  }
}
