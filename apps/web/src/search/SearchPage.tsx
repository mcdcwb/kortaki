import { useInfiniteQuery } from '@tanstack/react-query'
import { ChevronDown, List, Map as MapIcon, MapPin, Search, SearchX, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { authLink } from '../auth/redirect'
import { ClientHeader } from '../client/ClientHeader'
import { Button } from '../components/Button'
import { ErrorBlock } from '../components/QueryState'
import { apiRequest } from '../lib/api'
import { ESTABLISHMENT_TYPES, ESTABLISHMENT_TYPE_LABEL, type EstablishmentType } from '../lib/establishment-types'
import { LocationSheet } from './LocationSheet'
import { OptionSheet, type Option } from './OptionSheet'
import { SearchMap } from './SearchMap'
import { SearchResultCard } from './SearchResultCard'
import {
  activeFilterCount,
  DISTANCE_OPTIONS,
  locationLabel,
  placeProblemMessage,
  PRICE_RANGES,
  searchBody,
  SORT_LABEL,
  type Coordinates,
  type Distance,
  type SearchResponse,
  type SortOrder,
} from './search'
import { devicePositionAllowed, getDevicePosition, useSearchState, type SearchView } from './search-store'

type Sheet = 'location' | 'type' | 'distance' | 'price' | 'sort' | null

/** Search for establishments (/buscar). Open to everyone; a logged-in client sees it with the bottom menu. */
export function SearchPage() {
  const { user, token } = useAuth()
  const isClient = user?.role === 'CLIENT'
  const profileAddress = isClient && user.address ? [user.address.neighborhood, user.address.city].join(', ') : null
  const { filters, location, locationDecided, view, setFilters, clearFilters, setLocation, setView } = useSearchState()
  const [sheet, setSheet] = useState<Sheet>(null)

  // ─── Where to start from: the phone (if already allowed), the Profile address or nothing ───
  useEffect(() => {
    if (locationDecided) return
    let cancelled = false
    void (async () => {
      if (await devicePositionAllowed()) {
        try {
          const coordinates = await getDevicePosition()
          if (!cancelled) setLocation({ kind: 'device', coordinates })
          return
        } catch {
          // falls through to the Profile or nothing
        }
      }
      if (!cancelled) setLocation(profileAddress ? { kind: 'profile' } : { kind: 'none' })
    })()
    return () => {
      cancelled = true
    }
  }, [locationDecided, profileAddress, setLocation])

  // ─── The text waits for a pause in typing before searching ───
  const [text, setText] = useState(filters.q)
  useEffect(() => {
    const timer = setTimeout(() => setFilters({ q: text }), 400)
    return () => clearTimeout(timer)
  }, [text, setFilters])

  const query = useInfiniteQuery({
    queryKey: ['search', filters, location, isClient ? user.id : null],
    enabled: locationDecided,
    initialPageParam: { page: 1, position: null as Coordinates | null },
    queryFn: ({ pageParam }) =>
      apiRequest<SearchResponse>('/public/search', {
        method: 'POST',
        body: searchBody(filters, location, pageParam.page, pageParam.position),
        // Only a client's login matters (the API uses the Profile CEP); nobody else's is sent
        token: isClient ? token : null,
      }),
    // The next pages reuse the position the first page answered (no new lookup)
    getNextPageParam: (last, pages) => (last.hasMore ? { page: last.page + 1, position: pages[0]!.location } : undefined),
  })

  const first = query.data?.pages[0]
  const results = query.data?.pages.flatMap((p) => p.results) ?? []
  const hasLocation = Boolean(first?.location)
  const filterCount = activeFilterCount(filters)
  const priceLabel = PRICE_RANGES.find((r) => r.key === filters.priceKey)?.label

  return (
    <div className="mx-auto w-full max-w-lg px-5 pt-6 pb-8">
      {isClient ? <ClientHeader title="Buscar" /> : <VisitorHeader />}

      {/* ─── Text ─── */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-subtle" aria-hidden />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nome do lugar ou serviço"
          aria-label="Buscar por nome do estabelecimento ou serviço"
          maxLength={80}
          enterKeyHint="search"
          autoComplete="off"
          className="h-12 w-full rounded-xl border border-line-strong bg-card pr-12 pl-12 text-base text-ink outline-none transition placeholder:text-ink-subtle focus:border-accent focus:ring-2 focus:ring-line [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button
            type="button"
            onClick={() => {
              setText('')
              setFilters({ q: '' })
            }}
            aria-label="Limpar busca"
            className="absolute top-1/2 right-1.5 flex size-10 -translate-y-1/2 items-center justify-center rounded-full text-ink-faint hover:bg-muted"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>

      {/* ─── Where from ─── */}
      {location.kind !== 'none' && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink-soft">
            <MapPin className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{locationLabel(location)}</span>
          </p>
          <button
            type="button"
            onClick={() => setSheet('location')}
            className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-ink underline-offset-2 hover:underline"
          >
            Trocar
          </button>
        </div>
      )}

      {/* ─── Filters: chips that wrap to the next line (never scroll sideways) ─── */}
      <div role="group" aria-label="Filtros" className="mt-4 flex flex-wrap gap-2">
        <Chip active={filters.type !== null} onClick={() => setSheet('type')}>
          {filters.type ? ESTABLISHMENT_TYPE_LABEL[filters.type] : 'Tipo'}
        </Chip>
        <Chip active={filters.maxKm !== null} onClick={() => setSheet(hasLocation ? 'distance' : 'location')}>
          {filters.maxKm && hasLocation ? `Até ${filters.maxKm} km` : 'Distância'}
        </Chip>
        <Chip active={filters.priceKey !== null} onClick={() => setSheet('price')}>
          {priceLabel ?? 'Preço'}
        </Chip>
        <Chip active={filters.sort !== null} onClick={() => setSheet('sort')}>
          {first ? SORT_LABEL[first.sort] : 'Ordem'}
        </Chip>
      </div>
      {filterCount > 0 && (
        <div className="mt-2 flex justify-center">
          <button
            type="button"
            onClick={clearFilters}
            className="h-9 rounded-full px-3 text-sm font-medium text-ink-muted hover:bg-soft"
          >
            Limpar filtros
          </button>
        </div>
      )}

      <ViewSwitch view={view} onChange={setView} />

      {/* ─── Notices about the location ─── */}
      {first?.placeStatus && location.kind === 'place' && (
        <Notice tone="danger" action={{ label: 'Digitar outro local', onClick: () => setSheet('location') }}>
          {placeProblemMessage(first.placeStatus, location.text)} Por enquanto, a lista está por avaliação.
        </Notice>
      )}
      {first && !first.location && !first.placeStatus && (
        <Notice tone="quiet" action={{ label: 'Informar localização', onClick: () => setSheet('location') }}>
          {location.kind === 'profile'
            ? 'Não conseguimos achar seu endereço no mapa. Informe outra localização para ver os mais perto.'
            : 'Sem sua localização, a lista está por avaliação.'}
        </Notice>
      )}

      {/* ─── The map (same search, as pins) ─── */}
      {view === 'map' && (
        <section aria-label="Mapa" className="mt-4">
          {query.isError ? (
            <ErrorBlock error={query.error} onRetry={() => query.refetch()} />
          ) : (
            <SearchMap
              filters={filters}
              location={location}
              resolved={first?.location ?? null}
              listTotal={first?.total ?? null}
              ready={Boolean(first)}
              token={isClient ? token : null}
            />
          )}
        </section>
      )}

      {/* ─── The list ─── */}
      {view === 'list' && (
        <section aria-label="Resultados" aria-busy={query.isFetching} className="mt-4">
          {!locationDecided || query.isPending ? (
            <ResultsSkeleton />
          ) : query.isError ? (
            <ErrorBlock error={query.error} onRetry={() => query.refetch()} />
          ) : results.length === 0 ? (
            <Empty filtered={filterCount > 0 || Boolean(filters.q)} onClear={() => {
              setText('')
              setFilters({ q: '' })
              clearFilters()
            }} />
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-faint" aria-live="polite">
                {first!.total === 1 ? '1 estabelecimento' : `${first!.total} estabelecimentos`}
              </p>
              <ul className="space-y-3">
                {results.map((result) => (
                  <li key={result.slug}>
                    <SearchResultCard result={result} />
                  </li>
                ))}
              </ul>
              {query.hasNextPage && (
                <Button
                  variant="secondary"
                  className="mt-4"
                  loading={query.isFetchingNextPage}
                  onClick={() => query.fetchNextPage()}
                >
                  Ver mais
                </Button>
              )}
            </>
          )}
        </section>
      )}

      {/* ─── Sheets ─── */}
      <LocationSheet
        open={sheet === 'location'}
        onClose={() => setSheet(null)}
        current={location}
        profileAddress={profileAddress}
        onChoose={(choice) => {
          setLocation(choice)
          setSheet(null)
        }}
      />
      <OptionSheet<EstablishmentType | null>
        open={sheet === 'type'}
        onClose={() => setSheet(null)}
        title="Tipo"
        selected={filters.type}
        onSelect={(type) => setFilters({ type })}
        options={[
          { value: null, label: 'Todos' },
          ...ESTABLISHMENT_TYPES.map((t) => ({ value: t, label: ESTABLISHMENT_TYPE_LABEL[t] })),
        ]}
      />
      <OptionSheet<Distance | null>
        open={sheet === 'distance'}
        onClose={() => setSheet(null)}
        title="Distância"
        selected={filters.maxKm}
        onSelect={(maxKm) => setFilters({ maxKm })}
        options={[{ value: null, label: 'Qualquer distância' }, ...DISTANCE_OPTIONS.map((km) => ({ value: km, label: `Até ${km} km` }))]}
      />
      <OptionSheet<string | null>
        open={sheet === 'price'}
        onClose={() => setSheet(null)}
        title="Preço"
        selected={filters.priceKey}
        onSelect={(priceKey) => setFilters({ priceKey })}
        options={[
          { value: null, label: 'Qualquer preço', hint: 'O preço é o "a partir de" de cada lugar' },
          ...PRICE_RANGES.map((r) => ({ value: r.key, label: r.label })),
        ]}
      />
      <OptionSheet<SortOrder | null>
        open={sheet === 'sort'}
        onClose={() => setSheet(null)}
        title="Ordenar por"
        selected={filters.sort ?? first?.sort ?? null}
        onSelect={(sort) => setFilters({ sort })}
        options={(['distance', 'price', 'rating'] as const).map(
          (sort): Option<SortOrder> => ({
            value: sort,
            label: SORT_LABEL[sort],
            disabled: sort === 'distance' && !hasLocation,
            hint: sort === 'distance' && !hasLocation ? 'Informe sua localização para usar' : undefined,
          }),
        )}
      />
    </div>
  )
}

/** Visitors (and owners): "Kortakí" with "Entrar", no bottom menu. */
function VisitorHeader() {
  const { user } = useAuth()
  return (
    <header className="mb-6">
      <div className="flex items-center justify-between">
        <Link to="/" className="text-sm font-bold tracking-tight text-ink">
          Kortakí
        </Link>
        {!user && (
          <Link
            to={authLink('/entrar', '/buscar')}
            className="rounded-full px-3 py-1.5 text-sm font-semibold text-ink ring-1 ring-line hover:bg-soft"
          >
            Entrar
          </Link>
        )}
      </div>
      <h1 className="mt-4 text-2xl font-semibold text-ink">Buscar</h1>
    </header>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={`flex h-9 max-w-full items-center gap-1 rounded-full pr-3 pl-4 text-sm font-medium ring-1 transition ${
        active ? 'bg-accent text-on-accent ring-accent' : 'bg-card text-ink-soft ring-line hover:bg-soft'
      }`}
    >
      {children}
      <ChevronDown className="size-4" aria-hidden />
    </button>
  )
}

/** "Lista / Mapa": the same search as cards or as pins. */
function ViewSwitch({ view, onChange }: { view: SearchView; onChange: (view: SearchView) => void }) {
  const options = [
    { value: 'list' as const, label: 'Lista', icon: List },
    { value: 'map' as const, label: 'Mapa', icon: MapIcon },
  ]
  return (
    <div role="group" aria-label="Ver como" className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm transition ${
            view === value ? 'bg-card font-semibold text-ink shadow-sm' : 'font-medium text-ink-muted hover:text-ink'
          }`}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  )
}

function Notice({
  tone,
  action,
  children,
}: {
  tone: 'danger' | 'quiet'
  action: { label: string; onClick: () => void }
  children: ReactNode
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`mt-4 rounded-xl px-4 py-3 text-sm ${
        tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-card text-ink-muted ring-1 ring-line'
      }`}
    >
      <p>{children}</p>
      <button
        type="button"
        onClick={action.onClick}
        className="mt-1.5 font-semibold text-ink underline underline-offset-2"
      >
        {action.label}
      </button>
    </div>
  )
}

function Empty({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-2xl bg-card px-6 py-8 text-center ring-1 ring-line">
      <SearchX className="size-10 text-ink-ghost" aria-hidden />
      <p className="mt-3 font-medium text-ink">Nenhum estabelecimento encontrado</p>
      <p className="mt-1 text-sm text-ink-faint">
        {filtered ? 'Tente outra busca ou tire alguns filtros.' : 'Ainda não há estabelecimentos por aqui.'}
      </p>
      {filtered && (
        <button type="button" onClick={onClear} className="mt-4 rounded-lg px-3 py-2 text-sm font-semibold text-ink hover:bg-soft">
          Limpar busca e filtros
        </button>
      )}
    </div>
  )
}

function ResultsSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Carregando...</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex animate-pulse gap-4 rounded-2xl bg-card p-4 ring-1 ring-line" aria-hidden>
          <div className="size-14 shrink-0 rounded-full bg-muted" />
          <div className="flex-1 space-y-2 py-1">
            <div className="h-4 w-2/3 rounded bg-muted" />
            <div className="h-3 w-1/3 rounded bg-muted" />
            <div className="h-3 w-1/2 rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  )
}
