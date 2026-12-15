import { useAuth } from '../auth/auth-context'
import { useMySubscriptions, type MySubscription } from './queries'

// "R$ 0,00 no seu plano": before the client picks a day, an estimate based on
// the current period of their plan (what's left this month, or this week for a
// weekly limit). On the confirmation, what counts is what the API calculates
// for the chosen day (which may fall in the next period).

export type PlanPrice =
  /** Covered: R$ 0,00 */
  | { planName: string; limitReached: null }
  /** In the plan, but the limit of this month (or week) was already used: normal price */
  | { planName: string; limitReached: 'month' | 'week' }

/** How a service of the plan would be priced now. null = not in the plan. */
export function planPriceOf(sub: MySubscription, serviceId: string): PlanPrice | null {
  const item = sub.items.find((i) => i.serviceId === serviceId)
  if (!item) return null
  const planName = sub.plan.name
  if (item.remaining !== null) return { planName, limitReached: item.remaining > 0 ? null : 'month' }
  if (item.maxPerWeek !== null && (item.usedThisWeek ?? 0) >= item.maxPerWeek) return { planName, limitReached: 'week' }
  return { planName, limitReached: null }
}

/**
 * The client's plan prices at this business: a function that says, for each
 * service, whether it's R$ 0,00 now. Always null for visitors, owners, clients
 * without a plan there and plans with a pending payment (normal prices).
 */
export function usePlanPrices(slug: string): (serviceId: string) => PlanPrice | null {
  const { user } = useAuth()
  const { data } = useMySubscriptions({ enabled: user?.role === 'CLIENT' })
  const sub = data?.subscriptions.find((s) => s.status === 'ACTIVE' && s.establishment.slug === slug)
  return (serviceId) => (sub ? planPriceOf(sub, serviceId) : null)
}

/** Price the client would pay for the service: 0 when covered. */
export const estimatedCents = (priceCents: number, plan: PlanPrice | null) =>
  plan && plan.limitReached === null ? 0 : priceCents
