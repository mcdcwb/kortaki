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
        <div className="flex flex-col items-center rounded-2xl bg-card px-6 py-8 text-center ring-1 ring-line">
          <Heart className="size-10 text-ink-ghost" aria-hidden />
          <p className="mt-3 font-medium text-ink">Nenhum favorito ainda</p>
          <p className="mt-1 text-sm text-ink-faint">
            Toque no coração na página de um estabelecimento para guardar ele aqui.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">
          {data.establishments.map((e) => (
            <li key={e.slug} className="flex items-center gap-2 pr-3">
              <Link to={`/${e.slug}`} className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 hover:bg-soft">
                <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{e.name}</p>
                  {(e.city || e.state) && (
                    <p className="truncate text-sm text-ink-faint">{[e.city, e.state].filter(Boolean).join(' - ')}</p>
                  )}
                </div>
              </Link>
              <button
                type="button"
                onClick={() => toggle.mutate({ establishment: e, favorite: false })}
                className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-soft"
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
