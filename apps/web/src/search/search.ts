import type { EstablishmentType } from '../lib/establishment-types'

// The "Buscar" screen's rules, without the screen (tested in search.test.ts).
// The client's position is only sent in the body of POST /public/search and kept in memory:
// never in the address bar, never saved on the phone.

export type Coordinates = { latitude: number; longitude: number }

export type SortOrder = 'distance' | 'price' | 'rating'
export const DISTANCE_OPTIONS = [1, 3, 5, 10] as const
export type Distance = (typeof DISTANCE_OPTIONS)[number]

/** Where distances are measured from, as the client chose it. */
export type LocationChoice =
  | { kind: 'device'; coordinates: Coordinates }
  | { kind: 'place'; text: string }
  | { kind: 'profile' }
  | { kind: 'none' }

export type PriceRange = { key: string; label: string; minPriceCents?: number; maxPriceCents?: number }

export const PRICE_RANGES: PriceRange[] = [
  { key: 'ate-30', label: 'Até R$ 30', maxPriceCents: 3000 },
  { key: '30-60', label: 'R$ 30 a R$ 60', minPriceCents: 3000, maxPriceCents: 6000 },
  { key: '60-100', label: 'R$ 60 a R$ 100', minPriceCents: 6000, maxPriceCents: 10000 },
  { key: 'acima-100', label: 'Acima de R$ 100', minPriceCents: 10000 },
]

export const SORT_LABEL: Record<SortOrder, string> = {
  distance: 'Mais perto',
  price: 'Menor preço',
  rating: 'Melhor avaliação',
}

export type SearchFilters = {
  q: string
  type: EstablishmentType | null
  maxKm: Distance | null
  priceKey: string | null
  /** null = the default (mais perto with a location, otherwise melhor avaliação) */
  sort: SortOrder | null
}

export const EMPTY_FILTERS: SearchFilters = { q: '', type: null, maxKm: null, priceKey: null, sort: null }

export type SearchResult = {
  name: string
  slug: string
  logoUrl: string | null
  type: EstablishmentType | null
  neighborhood: string | null
  city: string | null
  rating: { average: number | null; count: number }
  fromPriceCents: number | null
  distanceKm: number | null
  latitude: number | null
  longitude: number | null
  isDemo: boolean
}

export type SearchLocation = Coordinates & { source: 'device' | 'profile' | 'place' }

export type SearchResponse = {
  results: SearchResult[]
  total: number
  hasMore: boolean
  page: number
  pageSize: number
  /** The position the API used (send it back for the next pages) */
  location: SearchLocation | null
  /** The typed neighborhood/CEP wasn't found (or the map service didn't answer) */
  placeStatus?: 'not_found' | 'error'
  /** What really applied (without a location: rating and no distance) */
  sort: SortOrder
  maxKm: Distance | null
}

/**
 * The body of POST /public/search. Later pages send the position the first page answered,
 * so a typed neighborhood or the Profile CEP isn't looked up again.
 */
export function searchBody(filters: SearchFilters, location: LocationChoice, page: number, resolved?: Coordinates | null) {
  const range = PRICE_RANGES.find((r) => r.key === filters.priceKey)
  const body: Record<string, unknown> = { page }
  const q = filters.q.trim()
  if (q) body.q = q
  if (filters.type) body.type = filters.type
  if (filters.maxKm) body.maxKm = filters.maxKm
  if (range?.minPriceCents !== undefined) body.minPriceCents = range.minPriceCents
  if (range?.maxPriceCents !== undefined) body.maxPriceCents = range.maxPriceCents
  if (filters.sort) body.sort = filters.sort

  if (resolved) body.position = { latitude: resolved.latitude, longitude: resolved.longitude }
  else if (location.kind === 'device') body.position = location.coordinates
  else if (location.kind === 'place') body.place = location.text
  // 'profile': nothing to send, the API reads the logged-in client's CEP
  return body
}

export type SearchPin = {
  slug: string
  name: string
  type: EstablishmentType | null
  latitude: number
  longitude: number
  /** null without a location */
  distanceKm: number | null
  isDemo: boolean
}

export type PinsResponse = { pins: SearchPin[]; total: number; location: SearchLocation | null }

/** The body of POST /public/search/pins: the same filters, without the page. */
export function pinsBody(filters: SearchFilters, location: LocationChoice, resolved?: Coordinates | null) {
  const { page: _page, ...body } = searchBody(filters, location, 1, resolved)
  return body
}

/**
 * The map's points, the nearest first: when labels would cover each other, the nearest ones stay.
 * The label is the name and, under it, the distance (only the name without a location).
 */
export function pinPoints(pins: SearchPin[]) {
  return [...pins]
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
    .map((p) => ({
      id: p.slug,
      label: p.name,
      sublabel: p.distanceKm !== null ? formatDistance(p.distanceKm) : undefined,
      latitude: p.latitude,
      longitude: p.longitude,
    }))
}

/** "12 no mapa" plus, when some have no position, how many are only in the list. */
export function mapSummary(pinsShown: number, pinsTotal: number, listTotal: number | null): string {
  const shown = pinsShown === 1 ? '1 estabelecimento no mapa' : `${pinsShown} estabelecimentos no mapa`
  const notes: string[] = []
  if (pinsTotal > pinsShown) notes.push(`mostrando os ${pinsShown} primeiros de ${pinsTotal}`)
  const withoutPosition = listTotal === null ? 0 : listTotal - pinsTotal
  if (withoutPosition > 0) {
    notes.push(withoutPosition === 1 ? '1 sem posição no mapa aparece só na lista' : `${withoutPosition} sem posição no mapa aparecem só na lista`)
  }
  return notes.length ? `${shown} (${notes.join('; ')})` : shown
}

/** The first page of a typed place or the Profile is resolved by the API; the next ones reuse it. */
export function needsResolvedPosition(location: LocationChoice) {
  return location.kind === 'place' || location.kind === 'profile'
}

/** "Perto de você", "Bairro/CEP: Batel", "Seu endereço" */
export function locationLabel(location: LocationChoice): string | null {
  switch (location.kind) {
    case 'device':
      return 'Perto de você'
    case 'place':
      return `Bairro/CEP: ${location.text}`
    case 'profile':
      return 'Seu endereço'
    case 'none':
      return null
  }
}

/** 0.35 -> "350 m", 2.26 -> "2,3 km", 12 -> "12 km" */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`
  const rounded = km < 10 ? Math.round(km * 10) / 10 : Math.round(km)
  return `${rounded.toLocaleString('pt-BR')} km`
}

/** How many filters are on (for "Limpar filtros"). The text doesn't count. */
export function activeFilterCount(filters: SearchFilters): number {
  return [filters.type, filters.maxKm, filters.priceKey, filters.sort].filter((v) => v !== null).length
}

/** The card's place: the neighborhood, or the city when there is none (fits next to the price). */
export function placeLine(result: Pick<SearchResult, 'neighborhood' | 'city'>): string | null {
  return result.neighborhood || result.city || null
}

/** Message for the typed neighborhood/CEP that couldn't be used. */
export function placeProblemMessage(status: 'not_found' | 'error', text: string): string {
  return status === 'not_found'
    ? `Não encontramos "${text}". Confira o nome do bairro (por exemplo, "Batel, Curitiba") ou digite o CEP.`
    : 'Não foi possível procurar esse local agora. Tente de novo em instantes.'
}
