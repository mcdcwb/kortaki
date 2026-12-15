import { Repeat } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatPrice } from '../../lib/format'
import { ServicesTabs } from '../ServicesTabs'
import { EmptyList, InactiveBadge, ListRow, NewButton } from '../ItemParts'
import { usePlans } from '../queries'

const NEW = '/painel/servicos/planos/novo'

/** Serviços → Planos: the business's subscription plans. */
export function PlansPage() {
  const { data, isPending, error, refetch } = usePlans()

  return (
    <>
      <ServicesTabs />
      <PageHeader
        title="Planos"
        subtitle="Assinaturas mensais que o cliente paga pelo app."
        action={data && data.plans.length > 0 && <NewButton to={NEW} label="Novo" />}
      />
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.plans.length === 0 ? (
        <EmptyList
          icon={<Repeat className="size-10 text-zinc-300" aria-hidden />}
          title="Nenhum plano ainda"
          text="Crie um plano com os serviços incluídos (ex.: 4 cortes por mês) e o preço mensal."
          action={<NewButton to={NEW} label="Criar plano" />}
        />
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
          {data.plans.map((plan) => (
            <ListRow key={plan.id} to={`/painel/servicos/planos/${plan.id}`}>
              <div className="flex items-center gap-2">
                <p className={`truncate font-medium ${plan.active ? 'text-zinc-900' : 'text-zinc-500'}`}>{plan.name}</p>
                {!plan.active && <InactiveBadge />}
              </div>
              <p className="truncate text-sm text-zinc-500">
                {formatPrice(plan.priceCents)}/mês · {plan.items.map((i) => i.serviceName).join(', ')}
              </p>
              <p className="text-sm text-zinc-600">
                {plan.subscriberCount === 0
                  ? 'Nenhum assinante'
                  : `${plan.subscriberCount} ${plan.subscriberCount === 1 ? 'assinante' : 'assinantes'}`}
              </p>
            </ListRow>
          ))}
        </ul>
      )}
    </>
  )
}
