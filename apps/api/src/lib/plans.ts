import type { Prisma, SubscriptionStatus } from '../generated/prisma/client.js'
import { addDays, nowInZone, weekdayOf, zonedToUtc } from './timezone.js'

// Plan rules (see CLAUDE.md, "Planos"):
// - Each included service: N per month, or unlimited (with an optional limit per week).
// - "Month" = the period paid on Stripe (e.g. 14/12 to 14/01), not the calendar month.
// - What isn't used doesn't carry over: each period starts from zero.
// - Usage isn't stored: it's the covered services of bookings that weren't
//   cancelled. So a cancelled booking gives its uses back by itself. A no-show counts.
// - A booking with several services: each one spends a use of its own item
//   (a service the plan doesn't cover, or without uses left, is paid normally).
// - Only an ACTIVE (paid) subscription covers new bookings. PAST_DUE doesn't.
// - A booking after the next charge is covered (and counts in the next period)
//   only if the subscription will renew. Marked to cancel: normal price.
// - Week = Monday to Sunday, in the business's time zone.

type Tx = Prisma.TransactionClient

/** Subscriptions that still "hold" a plan (its price and services): not cancelled. */
export const HOLDING_STATUSES: SubscriptionStatus[] = ['INCOMPLETE', 'ACTIVE', 'PAST_DUE']

/** "Plano Corte" for "Plano Corte", "plano Ouro" for "Ouro" (to use in a sentence). */
export const planInSentence = (name: string) => (/^plano\b/i.test(name.trim()) ? name.trim() : `plano ${name.trim()}`)

export type Period = { start: Date; end: Date }

/** Same day of the month `months` later (31/01 + 1 = 28/02), keeping the time. */
export function addMonths(date: Date, months: number, anchorDay = date.getUTCDate()): Date {
  const result = new Date(date)
  result.setUTCDate(1)
  result.setUTCMonth(result.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(anchorDay, lastDay))
  return result
}

type PeriodSource = { currentPeriodStart: Date; currentPeriodEnd: Date; cancelAtPeriodEnd: boolean }

/**
 * The paid (or to be paid) period a booking at `at` falls in. null when it is
 * after the end of a subscription that won't renew.
 */
export function periodOf(sub: PeriodSource, at: Date): Period | null {
  if (at < sub.currentPeriodEnd) return { start: sub.currentPeriodStart, end: sub.currentPeriodEnd }
  if (sub.cancelAtPeriodEnd) return null

  const anchorDay = sub.currentPeriodEnd.getUTCDate()
  let start = sub.currentPeriodEnd
  for (let months = 1; months <= 24; months++) {
    const end = addMonths(sub.currentPeriodEnd, months, anchorDay)
    if (at < end) return { start, end }
    start = end
  }
  return null
}

/** Monday 00:00 to the next Monday 00:00 of the week of `at`, in the business's time zone. */
export function weekOf(at: Date, timeZone: string): Period {
  const day = nowInZone(at, timeZone).date
  const monday = addDays(day, -((weekdayOf(day) + 6) % 7))
  return { start: zonedToUtc(monday, '00:00', timeZone), end: zonedToUtc(addDays(monday, 7), '00:00', timeZone) }
}

/** Covered uses of the subscription for a service, in bookings between two moments (not cancelled). */
export function countUses(tx: Tx, subscriptionId: string, serviceId: string, period: Period) {
  return tx.appointmentService.count({
    where: {
      subscriptionId,
      serviceId,
      appointment: { status: { not: 'CANCELLED' }, startsAt: { gte: period.start, lt: period.end } },
    },
  })
}

export type PlanItemRule = { serviceId: string; quantityPerMonth: number | null; maxPerWeek: number | null }

export type CoverageSubscription = PeriodSource & {
  id: string
  status: SubscriptionStatus
  plan: { name: string; items: PlanItemRule[] }
}

export type Coverage = { subscriptionId: string; planName: string }

/** The service is in the plan, but its limit for that month (or week) was already used. */
export type LimitReached = { planName: string; per: 'month' | 'week' }

/** Covered; or in the plan with the limit used up; or null (not in an active plan for that day). */
export type CoverageCheck = { coverage: Coverage; limit: null } | { coverage: null; limit: LimitReached } | null

/** Whether the subscription covers a service at that moment, and if not, whether it's because of the limit. */
export async function checkCoverage(
  tx: Tx,
  sub: CoverageSubscription,
  { serviceId, startsAt, timeZone }: { serviceId: string; startsAt: Date; timeZone: string },
): Promise<CoverageCheck> {
  if (sub.status !== 'ACTIVE') return null
  const item = sub.plan.items.find((i) => i.serviceId === serviceId)
  if (!item) return null
  const period = periodOf(sub, startsAt)
  if (!period) return null

  const limit = (per: LimitReached['per']) => ({ coverage: null, limit: { planName: sub.plan.name, per } })
  if (item.quantityPerMonth !== null) {
    if ((await countUses(tx, sub.id, serviceId, period)) >= item.quantityPerMonth) return limit('month')
  } else if (item.maxPerWeek !== null) {
    if ((await countUses(tx, sub.id, serviceId, weekOf(startsAt, timeZone))) >= item.maxPerWeek) return limit('week')
  }
  return { coverage: { subscriptionId: sub.id, planName: sub.plan.name }, limit: null }
}

export const coverageSubscriptionSelect = {
  id: true,
  status: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
  cancelAtPeriodEnd: true,
  plan: { select: { name: true, items: { select: { serviceId: true, quantityPerMonth: true, maxPerWeek: true } } } },
} as const satisfies Prisma.SubscriptionSelect

/**
 * For each service of the booking, the client's plan that covers it (coverage),
 * or null (normal price), and when it's normal price because the plan's limit
 * was used up, which limit. The services are different, so one never takes the use of another.
 * `lock`: inside a transaction, locks the subscriptions first, so two bookings
 * at the same moment can't both take the last use.
 */
export async function findCoverages(
  tx: Tx,
  input: { clientId: string; establishmentId: string; serviceIds: string[]; startsAt: Date; timeZone: string },
  { lock = false } = {},
): Promise<Map<string, { coverage: Coverage | null; limit: LimitReached | null }>> {
  const subscriptions = await tx.subscription.findMany({
    where: { clientId: input.clientId, establishmentId: input.establishmentId, status: 'ACTIVE' },
    select: coverageSubscriptionSelect,
    orderBy: { createdAt: 'asc' },
  })
  if (lock && subscriptions.length > 0) {
    await tx.$queryRaw`SELECT id FROM subscriptions WHERE client_id = ${input.clientId} AND establishment_id = ${input.establishmentId} AND status = 'ACTIVE' FOR UPDATE`
  }

  const result = new Map<string, { coverage: Coverage | null; limit: LimitReached | null }>()
  for (const serviceId of input.serviceIds) {
    let coverage: Coverage | null = null
    let limit: LimitReached | null = null
    for (const sub of subscriptions) {
      const check = await checkCoverage(tx, sub, { serviceId, startsAt: input.startsAt, timeZone: input.timeZone })
      if (check?.coverage) {
        coverage = check.coverage
        break
      }
      limit ??= check?.limit ?? null
    }
    result.set(serviceId, { coverage, limit: coverage ? null : limit })
  }
  return result
}

/** How much of each service was used in the current period (and this week, for weekly limits). */
export async function usageOf(
  tx: Tx,
  sub: { id: string; currentPeriodStart: Date; currentPeriodEnd: Date; plan: { items: PlanItemRule[] } },
  timeZone: string,
  now: Date,
) {
  const period = { start: sub.currentPeriodStart, end: sub.currentPeriodEnd }
  const week = weekOf(now, timeZone)
  return Promise.all(
    sub.plan.items.map(async (item) => {
      const used = await countUses(tx, sub.id, item.serviceId, period)
      const usedThisWeek = item.maxPerWeek !== null ? await countUses(tx, sub.id, item.serviceId, week) : null
      return {
        serviceId: item.serviceId,
        quantityPerMonth: item.quantityPerMonth,
        maxPerWeek: item.maxPerWeek,
        used,
        remaining: item.quantityPerMonth !== null ? Math.max(0, item.quantityPerMonth - used) : null,
        usedThisWeek,
      }
    }),
  )
}
