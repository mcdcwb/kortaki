import { Check } from 'lucide-react'

type Item = { serviceName: string; quantityPerMonth: number | null; maxPerWeek: number | null; serviceDeleted?: boolean }

/** "4 por mês", "Ilimitado (até 1 por semana)", "Ilimitado". */
export function itemAllowance(item: Omit<Item, 'serviceName'>): string {
  if (item.quantityPerMonth !== null) return `${item.quantityPerMonth} por mês`
  if (item.maxPerWeek !== null) return `Ilimitado (até ${item.maxPerWeek} por semana)`
  return 'Ilimitado'
}

/** The services included in a plan, one per line. */
export function PlanItems({ items }: { items: Item[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item.serviceName} className="flex items-start gap-2 text-sm text-ink-soft">
          <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
          <span>
            <span className="font-medium text-ink">{item.serviceName}</span>
            {item.serviceDeleted && <span className="text-ink-faint"> (excluído)</span>}: {itemAllowance(item).toLowerCase()}
          </span>
        </li>
      ))}
    </ul>
  )
}
