import { ChevronRight, Clock, LogOut, Star, Store, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { isAddressComplete } from '../../lib/address'
import { IncompleteAddressNotice } from '../IncompleteAddressNotice'
import { useEstablishment } from '../queries'
import { ShareLinkCard } from '../ShareLinkCard'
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
            className="size-14 rounded-full object-cover ring-1 ring-zinc-200"
          />
        ) : (
          <div className="flex size-14 items-center justify-center rounded-full bg-zinc-200 text-xl font-semibold text-zinc-600">
            {establishment?.name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold text-zinc-900">{establishment?.name ?? 'Ajustes'}</h1>
          <p className="truncate text-sm text-zinc-500">{user?.email}</p>
        </div>
      </header>

      {establishment && !isAddressComplete(establishment) && (
        <div className="mb-4">
          <IncompleteAddressNotice>
            <Link
              to="/painel/ajustes/negocio#endereco"
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-amber-900 underline"
            >
              Completar endereço
            </Link>
          </IncompleteAddressNotice>
        </div>
      )}

      <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
        {items.map(({ to, label, description, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-4 px-5 py-4 hover:bg-zinc-50">
              <Icon className="size-6 shrink-0 text-zinc-500" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-zinc-900">{label}</span>
                <span className="block truncate text-sm text-zinc-500">{description}</span>
              </span>
              <ChevronRight className="size-5 text-zinc-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>

      {establishment && (
        <div className="mt-4">
          <ShareLinkCard slug={establishment.slug} name={establishment.name} />
        </div>
      )}

      <RestoreDemoButton className="mt-4" />

      <button
        type="button"
        onClick={() => logout()}
        className="mt-4 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-4 text-left font-medium text-red-600 ring-1 ring-zinc-200 hover:bg-red-50"
      >
        <LogOut className="size-6" aria-hidden />
        Sair
      </button>
    </>
  )
}
