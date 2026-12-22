import { useQuery } from '@tanstack/react-query'
import { MapPinOff } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router'
import { MapView, type MapViewHandle } from '../components/map/MapView'
import { ErrorBlock } from '../components/QueryState'
import { apiRequest } from '../lib/api'
import {
  mapSummary,
  pinPoints,
  pinsBody,
  type LocationChoice,
  type PinsResponse,
  type SearchFilters,
  type SearchLocation,
} from './search'

type SearchMapProps = {
  filters: SearchFilters
  location: LocationChoice
  /** The position the list's first page answered (no new lookup of a typed place or the Profile) */
  resolved: SearchLocation | null
  listTotal: number | null
  /** false while the list's first page (and so the position) isn't there yet */
  ready: boolean
  token: string | null
}

/**
 * The "Mapa" view: the same search as pins (up to 300), each with a label (name and distance).
 * Tapping a pin or its label opens the business's page.
 */
export function SearchMap({ filters, location, resolved, listTotal, ready, token }: SearchMapProps) {
  const mapRef = useRef<MapViewHandle>(null)
  const navigate = useNavigate()

  const query = useQuery({
    queryKey: ['search-pins', filters, location, resolved, token],
    enabled: ready,
    queryFn: () =>
      apiRequest<PinsResponse>('/public/search/pins', { method: 'POST', body: pinsBody(filters, location, resolved), token }),
  })

  const pins = query.data?.pins
  const points = useMemo(() => pinPoints(pins ?? []), [pins])
  const userLocation = resolved?.source === 'device' ? resolved : null

  // New pins: frame them all. The map loads on demand, so wait until it's there.
  useEffect(() => {
    if (!pins?.length) return
    let tries = 0
    const timer = setInterval(() => {
      if (mapRef.current || ++tries > 50) {
        clearInterval(timer)
        mapRef.current?.showAllPoints()
      }
    }, 100)
    return () => clearInterval(timer)
  }, [pins])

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
          label="Mapa dos estabelecimentos. Toque num pino para abrir a página"
          points={points}
          showLabels
          onPointClick={(slug) => navigate(`/${slug}`)}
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
      </div>
    </div>
  )
}
