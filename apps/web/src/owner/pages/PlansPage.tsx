import { Repeat } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatPrice } from '../../lib/format'
import { ServicesTabs } from '../ServicesTabs'
import { DeactivatedRow, DeactivatedSection, EmptyList, ListRow, NewButton, NoActiveItems } from '../ItemParts'
import { useDeletePlan, usePlans, useSavePlan, type OwnerPlan } from '../queries'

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
          icon={<Repeat className="size-10 text-ink-ghost" aria-hidden />}
          title="Nenhum plano ainda"
          text="Crie um plano com os serviços incluídos (ex.: 4 cortes por mês) e o preço mensal."
          action={<NewButton to={NEW} label="Criar plano" />}
        />
      ) : (
        <PlanLists plans={data.plans} />
      )}
    </>
  )
}

const DELETE_TEXT =
  'Excluir este plano? Ele some da sua lista e não poderá ser reativado. Quem já assinou continua vendo o nome.'

/** Active plans, then the deactivated ones in "Desativados". */
function PlanLists({ plans }: { plans: OwnerPlan[] }) {
  const save = useSavePlan()
  const remove = useDeletePlan()
  const active = plans.filter((p) => p.active)
  const inactive = plans.filter((p) => !p.active)

  return (
    <>
      {active.length === 0 ? (
        <NoActiveItems text="Nenhum plano ativo. Reative um abaixo ou crie um novo." />
      ) : (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">
          {active.map((plan) => (
            <ListRow key={plan.id} to={`/painel/servicos/planos/${plan.id}`}>
              <p className="truncate font-medium text-ink">{plan.name}</p>
              <PlanDetails plan={plan} />
            </ListRow>
          ))}
        </ul>
      )}
      <DeactivatedSection count={inactive.length}>
        {inactive.map((plan) => (
          <DeactivatedRow
            key={plan.id}
            to={`/painel/servicos/planos/${plan.id}`}
            confirmText={DELETE_TEXT}
            onReactivate={() => save.mutateAsync({ id: plan.id, data: { active: true } })}
            onDelete={() => remove.mutateAsync(plan.id)}
          >
            <p className="truncate font-medium text-ink-faint">{plan.name}</p>
            <PlanDetails plan={plan} />
          </DeactivatedRow>
        ))}
      </DeactivatedSection>
    </>
  )
}

function PlanDetails({ plan }: { plan: OwnerPlan }) {
  return (
    <>
      <p className="truncate text-sm text-ink-faint">
        {formatPrice(plan.priceCents)}/mês ·{' '}
        {plan.items.map((i) => (i.serviceDeleted ? `${i.serviceName} (excluído)` : i.serviceName)).join(', ')}
      </p>
      <p className="text-sm text-ink-muted">
        {plan.subscriberCount === 0
          ? 'Nenhum assinante'
          : `${plan.subscriberCount} ${plan.subscriberCount === 1 ? 'assinante' : 'assinantes'}`}
      </p>
    </>
  )
}
