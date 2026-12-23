import { ChevronRight, Clock, LogOut, Star, Store, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { isAddressComplete } from '../../lib/address'
import { IncompleteAddressNotice } from '../IncompleteAddressNotice'
import { PaymentsAccountCard } from '../PaymentsAccountCard'
import { SearchSetupNotice } from '../SearchSetupNotice'
import { useEstablishment } from '../queries'
import { ShareLinkCard } from '../ShareLinkCard'
import { AppearanceRow } from '../../components/Appearance'
import { RestoreDemoButton } from '../../components/RestoreDemoButton'

const items: { to: string; label: string; description: string; icon: LucideIcon }[] = [
  {
    to: '/painel/ajustes/negocio',
    label: 'Dados do negócio',
    description: 'Nome, logo, capa, endereço e link',
    icon: Store,
  },
  {
    to: '/painel/ajustes/horarios',
    label: 'Horário de funcionamento',
    description: 'Dias, horários e intervalo',
    icon: Clock,
  },
  {
    to: '/painel/ajustes/avaliacoes',
    label: 'Avaliações',
    description: 'Notas dos clientes e suas respostas',
    icon: Star,
  },
]

export function SettingsPage() {
  const { user, logout } = useAuth()
  const { data } = useEstablishment()
  const establishment = data?.establishment

  return (
    <>
      <header className="mb-6 flex items-center gap-4">
        {establishment?.logoUrl ? (
          <img
            src={establishment.logoUrl}
            alt=""
            className="size-14 rounded-full object-cover ring-1 ring-line"
          />
        ) : (
          <div className="flex size-14 items-center justify-center rounded-full bg-strong text-xl font-semibold text-ink-muted">
            {establishment?.name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold text-ink">{establishment?.name ?? 'Ajustes'}</h1>
          <p className="truncate text-sm text-ink-faint">{user?.email}</p>
        </div>
      </header>

      {establishment && <SearchSetupNotice establishment={establishment} />}

      {establishment && !isAddressComplete(establishment) && (
        <div className="mb-4">
          <IncompleteAddressNotice>
            <Link
              to="/painel/ajustes/negocio#endereco"
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-warn underline"
            >
              Completar endereço
            </Link>
          </IncompleteAddressNotice>
        </div>
      )}

      <PaymentsAccountCard />

      <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">
        {items.map(({ to, label, description, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-4 px-5 py-4 hover:bg-soft">
              <Icon className="size-6 shrink-0 text-ink-faint" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{label}</span>
                <span className="block truncate text-sm text-ink-faint">{description}</span>
              </span>
              <ChevronRight className="size-5 text-ink-subtle" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>

      <AppearanceRow className="mt-4" />

      {establishment && (
        <div className="mt-4">
          <ShareLinkCard slug={establishment.slug} name={establishment.name} />
        </div>
      )}

      <RestoreDemoButton className="mt-4" />

      <button
        type="button"
        onClick={() => logout()}
        className="mt-4 flex w-full items-center gap-4 rounded-2xl bg-card px-5 py-4 text-left font-medium text-danger ring-1 ring-line hover:bg-danger-soft"
      >
        <LogOut className="size-6" aria-hidden />
        Sair
      </button>
    </>
  )
}
