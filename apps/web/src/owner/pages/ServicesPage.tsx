import { AlertCircle, Scissors } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatDuration, formatPrice } from '../../lib/format'
import { ServicesTabs } from '../ServicesTabs'
import { DeactivatedRow, DeactivatedSection, EmptyList, ListRow, NewButton, NoActiveItems } from '../ItemParts'
import { useDeleteItem, useReactivateItem, useServices, type Service } from '../queries'

const DELETE_TEXT =
  'Excluir este serviço? Ele some da sua lista e não poderá ser reativado. Os agendamentos antigos continuam mostrando o nome e o valor.'

export function ServicesPage() {
  const { data, isPending, error, refetch } = useServices()

  return (
    <>
      <ServicesTabs />
      <PageHeader
        title="Serviços"
        subtitle="O que seus clientes podem agendar."
        action={data && data.services.length > 0 && <NewButton to="/painel/servicos/novo" label="Novo" />}
      />

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.services.length === 0 ? (
        <EmptyList
          icon={<Scissors className="size-10 text-ink-ghost" aria-hidden />}
          title="Nenhum serviço cadastrado"
          text="Cadastre o que você oferece, com preço e duração."
          action={<NewButton to="/painel/servicos/novo" label="Cadastrar serviço" />}
        />
      ) : (
        <ServiceLists services={data.services} />
      )}
    </>
  )
}

/** Active services, then the deactivated ones in "Desativados". */
function ServiceLists({ services }: { services: Service[] }) {
  const reactivate = useReactivateItem('services')
  const remove = useDeleteItem('services')
  const active = services.filter((s) => s.active)
  const inactive = services.filter((s) => !s.active)

  return (
    <>
      {active.length === 0 ? (
        <NoActiveItems text="Nenhum serviço ativo. Reative um abaixo ou cadastre um novo." />
      ) : (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">
          {active.map((service) => (
            <ServiceRow key={service.id} service={service} />
          ))}
        </ul>
      )}
      <DeactivatedSection count={inactive.length}>
        {inactive.map((service) => (
          <DeactivatedRow
            key={service.id}
            to={`/painel/servicos/${service.id}`}
            confirmText={DELETE_TEXT}
            onReactivate={() => reactivate.mutateAsync(service.id)}
            onDelete={() => remove.mutateAsync(service.id)}
          >
            <p className="truncate font-medium text-ink-faint">{service.name}</p>
            <p className="text-sm text-ink-muted">
              {formatDuration(service.durationMinutes)} · {formatPrice(service.priceCents)}
            </p>
          </DeactivatedRow>
        ))}
      </DeactivatedSection>
    </>
  )
}

function ServiceRow({ service }: { service: Service }) {
  const count = service.professionalCount

  return (
    <ListRow to={`/painel/servicos/${service.id}`}>
      <p className="truncate font-medium text-ink">{service.name}</p>
      <p className="text-sm text-ink-muted">
        {formatDuration(service.durationMinutes)} · {formatPrice(service.priceCents)}
      </p>
      {count === 0 ? (
        // Without a professional, clients can't book this service
        <p className="mt-1 flex items-center gap-1 text-sm text-warn">
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          Nenhum profissional faz este serviço
        </p>
      ) : (
        <p className="text-sm text-ink-faint">
          {count} {count === 1 ? 'profissional' : 'profissionais'}
        </p>
      )}
    </ListRow>
  )
}
