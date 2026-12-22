import { MapPin, Star } from 'lucide-react'
import { Link } from 'react-router'
import { EstablishmentLogo } from '../client/EstablishmentLogo'
import { formatRating, reviewCountLabel } from '../components/Stars'
import { ESTABLISHMENT_TYPE_LABEL } from '../lib/establishment-types'
import { formatPrice } from '../lib/format'
import { formatDistance, placeLine, type SearchResult } from './search'

/** One establishment in the list: logo, name, type, distance, stars, neighborhood and "a partir de". */
export function SearchResultCard({ result }: { result: SearchResult }) {
  const place = placeLine(result)
  const { average, count } = result.rating

  return (
    <Link
      to={`/${result.slug}`}
      className="flex gap-4 rounded-2xl bg-card p-4 ring-1 ring-line transition hover:bg-soft active:bg-muted"
    >
      <EstablishmentLogo name={result.name} logoUrl={result.logoUrl} size="size-14" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 font-semibold leading-snug text-ink">{result.name}</p>
          {result.distanceKm !== null && (
            <span className="shrink-0 text-sm font-medium text-ink-muted">{formatDistance(result.distanceKm)}</span>
          )}
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-faint">
          {result.type && <span>{ESTABLISHMENT_TYPE_LABEL[result.type]}</span>}
          {result.isDemo && (
            <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">Demonstração</span>
          )}
        </div>

        <p className="mt-1.5 flex items-center gap-1 text-sm">
          {average !== null ? (
            <>
              <Star className="size-4 fill-star text-star" aria-hidden />
              <span className="font-semibold text-ink">{formatRating(average)}</span>
              <span className="text-ink-faint">({reviewCountLabel(count)})</span>
            </>
          ) : (
            <span className="text-ink-faint">Sem avaliações ainda</span>
          )}
        </p>

        <div className="mt-1 flex items-end justify-between gap-3 text-sm">
          {place ? (
            <span className="flex min-w-0 items-center gap-1 text-ink-faint">
              <MapPin className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{place}</span>
            </span>
          ) : (
            <span />
          )}
          {result.fromPriceCents !== null && (
            <span className="shrink-0 text-ink-muted">
              a partir de <span className="font-semibold text-ink">{formatPrice(result.fromPriceCents)}</span>
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
