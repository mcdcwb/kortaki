import { Heart } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { EstablishmentLogo } from '../EstablishmentLogo'
import { useFavorites, useToggleFavorite } from '../queries'
import { ClientHeader } from '../ClientHeader'

export function FavoritesPage() {
  const { data, isPending, error, refetch } = useFavorites()
  const toggle = useToggleFavorite()

  return (
    <>
      <ClientHeader title="Favoritos" backTo="/perfil" />
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.establishments.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
          <Heart className="size-10 text-zinc-300" aria-hidden />
          <p className="mt-3 font-medium text-zinc-900">Nenhum favorito ainda</p>
          <p className="mt-1 text-sm text-zinc-500">
            Toque no coração na página de um estabelecimento para guardar ele aqui.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
          {data.establishments.map((e) => (
            <li key={e.slug} className="flex items-center gap-2 pr-3">
              <Link to={`/${e.slug}`} className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 hover:bg-zinc-50">
                <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-zinc-900">{e.name}</p>
                  {(e.city || e.state) && (
                    <p className="truncate text-sm text-zinc-500">{[e.city, e.state].filter(Boolean).join(' - ')}</p>
                  )}
                </div>
              </Link>
              <button
                type="button"
                onClick={() => toggle.mutate({ establishment: e, favorite: false })}
                className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
