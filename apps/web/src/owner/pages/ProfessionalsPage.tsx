import { AlertCircle, Users } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatPhone } from '../../lib/phone'
import { EmptyList, InactiveBadge, ListRow, NewButton } from '../ItemParts'
import { useProfessionals, type Professional } from '../queries'

export function ProfessionalsPage() {
  const { data, isPending, error, refetch } = useProfessionals()

  return (
    <>
      <PageHeader
        title="Equipe"
        subtitle="Quem atende seus clientes. Se você também atende, cadastre-se aqui."
        action={data && data.professionals.length > 0 && <NewButton to="/painel/equipe/novo" label="Novo" />}
      />

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.professionals.length === 0 ? (
        <EmptyList
          icon={<Users className="size-10 text-zinc-300" aria-hidden />}
          title="Nenhum profissional cadastrado"
          text="Cadastre quem atende e escolha os serviços que cada um faz."
          action={<NewButton to="/painel/equipe/novo" label="Cadastrar profissional" />}
        />
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
          {data.professionals.map((professional) => (
            <ProfessionalRow key={professional.id} professional={professional} />
          ))}
        </ul>
      )}
    </>
  )
}

function Avatar({ name, muted }: { name: string; muted?: boolean }) {
  return (
    <div
      className={`flex size-11 shrink-0 items-center justify-center rounded-full text-lg font-semibold ${
        muted ? 'bg-zinc-100 text-zinc-400' : 'bg-zinc-200 text-zinc-700'
      }`}
      aria-hidden
    >
      {name.charAt(0).toUpperCase()}
    </div>
  )
}

function ProfessionalRow({ professional }: { professional: Professional }) {
  const services = professional.services.filter((s) => s.active)

  return (
    <ListRow to={`/painel/equipe/${professional.id}`}>
      <div className="flex items-center gap-3">
        <Avatar name={professional.name} muted={!professional.active} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`truncate font-medium ${professional.active ? 'text-zinc-900' : 'text-zinc-500'}`}>
              {professional.name}
            </span>
            {!professional.active && <InactiveBadge />}
          </div>
          {professional.phone && <p className="text-sm text-zinc-500">{formatPhone(professional.phone)}</p>}
          {services.length > 0 ? (
            <p className="truncate text-sm text-zinc-600">{services.map((s) => s.name).join(', ')}</p>
          ) : (
            professional.active && (
              <p className="flex items-center gap-1 text-sm text-amber-700">
                <AlertCircle className="size-4 shrink-0" aria-hidden />
                Nenhum serviço marcado
              </p>
            )
          )}
        </div>
      </div>
    </ListRow>
  )
}
