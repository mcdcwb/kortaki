import { AlertCircle, Users } from 'lucide-react'
import { Avatar } from '../../components/Avatar'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatPhone } from '../../lib/phone'
import { DeactivatedRow, DeactivatedSection, EmptyList, ListRow, NewButton, NoActiveItems } from '../ItemParts'
import { useDeleteItem, useProfessionals, useReactivateItem, type Professional } from '../queries'

const DELETE_TEXT =
  'Excluir este profissional? Ele some da sua lista e não poderá ser reativado. Os agendamentos antigos continuam mostrando o nome.'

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
          icon={<Users className="size-10 text-ink-ghost" aria-hidden />}
          title="Nenhum profissional cadastrado"
          text="Cadastre quem atende e escolha os serviços que cada um faz."
          action={<NewButton to="/painel/equipe/novo" label="Cadastrar profissional" />}
        />
      ) : (
        <ProfessionalLists professionals={data.professionals} />
      )}
    </>
  )
}

/** Active professionals, then the deactivated ones in "Desativados". */
function ProfessionalLists({ professionals }: { professionals: Professional[] }) {
  const reactivate = useReactivateItem('professionals')
  const remove = useDeleteItem('professionals')
  const active = professionals.filter((p) => p.active)
  const inactive = professionals.filter((p) => !p.active)

  return (
    <>
      {active.length === 0 ? (
        <NoActiveItems text="Nenhum profissional ativo. Reative um abaixo ou cadastre um novo." />
      ) : (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">
          {active.map((professional) => (
            <ProfessionalRow key={professional.id} professional={professional} />
          ))}
        </ul>
      )}
      <DeactivatedSection count={inactive.length}>
        {inactive.map((professional) => (
          <DeactivatedRow
            key={professional.id}
            to={`/painel/equipe/${professional.id}`}
            confirmText={DELETE_TEXT}
            onReactivate={() => reactivate.mutateAsync(professional.id)}
            onDelete={() => remove.mutateAsync(professional.id)}
          >
            <div className="flex items-center gap-3">
              <Avatar name={professional.name} url={professional.avatarUrl} size="size-11" muted />
              <div className="min-w-0">
                <p className="truncate font-medium text-ink-faint">{professional.name}</p>
                {professional.phone && <p className="text-sm text-ink-faint">{formatPhone(professional.phone)}</p>}
              </div>
            </div>
          </DeactivatedRow>
        ))}
      </DeactivatedSection>
    </>
  )
}

function ProfessionalRow({ professional }: { professional: Professional }) {
  const services = professional.services.filter((s) => s.active)

  return (
    <ListRow to={`/painel/equipe/${professional.id}`}>
      <div className="flex items-center gap-3">
        <Avatar name={professional.name} url={professional.avatarUrl} size="size-11" />
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{professional.name}</p>
          {professional.phone && <p className="text-sm text-ink-faint">{formatPhone(professional.phone)}</p>}
          {services.length > 0 ? (
            <p className="truncate text-sm text-ink-muted">{services.map((s) => s.name).join(', ')}</p>
          ) : (
            <p className="flex items-center gap-1 text-sm text-warn">
              <AlertCircle className="size-4 shrink-0" aria-hidden />
              Nenhum serviço marcado
            </p>
          )}
        </div>
      </div>
    </ListRow>
  )
}
