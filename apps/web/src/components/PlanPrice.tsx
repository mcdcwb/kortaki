import { BadgeCheck } from 'lucide-react'
import { formatPrice } from '../lib/format'

/** Price of a service: normal, or covered by the client's plan (~~R$ 50,00~~ R$ 0,00). */
export function PlanPrice({ cents, covered, className = '' }: { cents: number; covered: boolean; className?: string }) {
  if (!covered) return <span className={className}>{formatPrice(cents)}</span>
  return (
    <span className={`inline-flex items-baseline gap-1.5 ${className}`}>
      <s className="text-sm font-normal text-zinc-400" aria-label={`de ${formatPrice(cents)}`}>
        {formatPrice(cents)}
      </s>
      <span>{formatPrice(0)}</span>
    </span>
  )
}

/** "No seu plano · Completo" */
export function PlanBadge({ planName }: { planName: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
      <BadgeCheck className="size-3.5 shrink-0" aria-hidden />
      No seu plano · {planName}
    </span>
  )
}

/** Under a service: "No seu plano · X", or the plan's limit already used (normal price). */
export function PlanNote({ plan }: { plan: { planName: string; limitReached: 'month' | 'week' | null } | null }) {
  if (!plan) return null
  if (plan.limitReached === null) return <PlanBadge planName={plan.planName} />
  return (
    <span className="block text-xs leading-snug font-medium text-amber-700">
      Limite do plano atingido {plan.limitReached === 'month' ? 'este mês' : 'nesta semana'}
    </span>
  )
}
