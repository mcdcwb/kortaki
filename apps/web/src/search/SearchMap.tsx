import { useQuery } from '@tanstack/react-query'
import { ChevronRight, MapPinOff, Star, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { EstablishmentLogo } from '../client/EstablishmentLogo'
import { MapView, type MapPoint, type MapViewHandle } from '../components/map/MapView'
import { ErrorBlock } from '../components/QueryState'
import { formatRating } from '../components/Stars'
import { apiRequest } from '../lib/api'
import { ESTABLISHMENT_TYPE_LABEL } from '../lib/establishment-types'
import { formatPrice } from '../lib/format'
import {
  formatDistance,
  mapSummary,
  pinsBody,
  type LocationChoice,
  type PinsResponse,
  type SearchFilters,
  type SearchLocation,
  type SearchPin,
  type SearchResult,
} from './search'

type SearchMapProps = {
  filters: SearchFilters
  location: LocationChoice
  /** The position the list's first page answered (no new lookup of a typed place or the Profile) */
  resolved: SearchLocation | null
  /** The list's results already loaded: the card shows more about a pin when it's among them */
  listResults: SearchResult[]
  listTotal: number | null
  /** false while the list's first page (and so the position) isn't there yet */
  ready: boolean
  token: string | null
}

/** The "Mapa" view: the same search as pins (up to 300). Tapping a pin opens a small card. */
export function SearchMap({ filters, location, resolved, listResults, listTotal, ready, token }: SearchMapProps) {
  const mapRef = useRef<MapViewHandle>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['search-pins', filters, location, resolved, token],
    enabled: ready,
    queryFn: () =>
      apiRequest<PinsResponse>('/public/search/pins', { method: 'POST', body: pinsBody(filters, location, resolved), token }),
  })

  const pins = query.data?.pins
  const points = useMemo<MapPoint[]>(
    () => (pins ?? []).map((p) => ({ id: p.slug, label: p.name, latitude: p.latitude, longitude: p.longitude })),
    [pins],
  )
  const userLocation = resolved?.source === 'device' ? resolved : null

  // New pins: frame them all. The map loads on demand, so wait until it's there.
  useEffect(() => {
    if (!pins?.length) return
    setSelected((current) => (current && pins.some((p) => p.slug === current) ? current : null))
    let tries = 0
    const timer = setInterval(() => {
      if (mapRef.current || ++tries > 50) {
        clearInterval(timer)
        mapRef.current?.showAllPoints()
      }
    }, 100)
    return () => clearInterval(timer)
  }, [pins])

  const selectedPin = pins?.find((p) => p.slug === selected) ?? null
  const selectedResult = listResults.find((r) => r.slug === selected) ?? null

  if (query.isError) return <ErrorBlock error={query.error} onRetry={() => query.refetch()} />

  return (
    <div>
      <p className="mb-3 text-sm text-ink-faint" aria-live="polite">
        {pins ? mapSummary(pins.length, query.data!.total, listTotal) : 'Carregando o mapa...'}
      </p>

      <div className="relative">
        {/* Renders right away (the map library starts loading); the pins come when the search answers */}
        <MapView
          ref={mapRef}
          label="Mapa dos estabelecimentos"
          points={points}
          selectedId={selected}
          onPointClick={(slug) => {
            setSelected(slug)
            // Brings the tapped pin to the middle, above the card
            const pin = pins?.find((p) => p.slug === slug)
            if (pin) mapRef.current?.centerOn(pin)
          }}
          onMapClick={() => setSelected(null)}
          center={resolved}
          zoom={resolved ? 13 : undefined}
          userLocation={userLocation}
          // Fits on a phone under the filters, also above the client's bottom menu
          className="h-[calc(100dvh-30rem)] min-h-64 overflow-hidden rounded-2xl ring-1 ring-line"
        />

        {pins && pins.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center gap-2 rounded-xl bg-card px-4 py-3 text-sm text-ink-muted shadow-md ring-1 ring-line">
            <MapPinOff className="size-5 shrink-0" aria-hidden />
            Nenhum estabelecimento desta busca está no mapa.
          </div>
        )}

        {selectedPin && (
          <PinCard pin={selectedPin} result={selectedResult} onClose={() => setSelected(null)} />
        )}
      </div>
    </div>
  )
}

/** The card over the bottom of the map, for the tapped pin. The whole card opens the page. */
function PinCard({ pin, result, onClose }: { pin: SearchPin; result: SearchResult | null; onClose: () => void }) {
  return (
    <div className="absolute inset-x-3 bottom-7 z-10 flex items-center rounded-2xl bg-card shadow-lg ring-1 ring-line">
      <Link
        to={`/${pin.slug}`}
        aria-label={`Ver página de ${pin.name}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-l-2xl p-3 hover:bg-soft"
      >
        <EstablishmentLogo name={pin.name} logoUrl={result?.logoUrl ?? null} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{pin.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-ink-faint">
            {[pin.type && ESTABLISHMENT_TYPE_LABEL[pin.type], result?.distanceKm != null && formatDistance(result.distanceKm)]
              .filter(Boolean)
              .join(' · ')}
            {pin.isDemo && (
              <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">Demonstração</span>
            )}
          </p>
          {result && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm">
              {result.rating.average !== null && (
                <span className="flex items-center gap-1">
                  <Star className="size-4 fill-star text-star" aria-hidden />
                  <span className="font-semibold text-ink">{formatRating(result.rating.average)}</span>
                  <span className="text-ink-faint">({result.rating.count})</span>
                </span>
              )}
              {result.fromPriceCents !== null && (
                <span className="text-ink-muted">
                  a partir de <span className="font-semibold text-ink">{formatPrice(result.fromPriceCents)}</span>
                </span>
              )}
            </p>
          )}
        </div>
        <ChevronRight className="size-5 shrink-0 text-ink-faint" aria-hidden />
      </Link>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar"
        className="mr-1 flex size-10 shrink-0 items-center justify-center self-start rounded-full text-ink-faint hover:bg-muted"
      >
        <X className="size-5" aria-hidden />
      </button>
    </div>
  )
}
