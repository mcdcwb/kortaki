import { AlertCircle, Scissors } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatDuration, formatPrice } from '../../lib/format'
import { ServicesTabs } from '../ServicesTabs'
import { EmptyList, InactiveBadge, ListRow, NewButton } from '../ItemParts'
import { useServices, type Service } from '../queries'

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
          icon={<Scissors className="size-10 text-zinc-300" aria-hidden />}
          title="Nenhum serviço cadastrado"
          text="Cadastre o que você oferece, com preço e duração."
          action={<NewButton to="/painel/servicos/novo" label="Cadastrar serviço" />}
        />
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
          {data.services.map((service) => (
            <ServiceRow key={service.id} service={service} />
          ))}
        </ul>
      )}
    </>
  )
}

function ServiceRow({ service }: { service: Service }) {
  const count = service.professionalCount

  return (
    <ListRow to={`/painel/servicos/${service.id}`}>
      <div className="flex items-center gap-2">
        <span className={`truncate font-medium ${service.active ? 'text-zinc-900' : 'text-zinc-500'}`}>
          {service.name}
        </span>
        {!service.active && <InactiveBadge />}
      </div>
      <p className="text-sm text-zinc-600">
        {formatDuration(service.durationMinutes)} · {formatPrice(service.priceCents)}
      </p>
      {service.active &&
        (count === 0 ? (
          // Without a professional, clients can't book this service
          <p className="mt-1 flex items-center gap-1 text-sm text-amber-700">
            <AlertCircle className="size-4 shrink-0" aria-hidden />
            Nenhum profissional faz este serviço
          </p>
        ) : (
          <p className="text-sm text-zinc-500">
            {count} {count === 1 ? 'profissional' : 'profissionais'}
          </p>
        ))}
    </ListRow>
  )
}
