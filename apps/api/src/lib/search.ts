import { z } from 'zod'
import { Prisma } from '../generated/prisma/client.js'
import { geocoding, type Coordinates } from './geocoding.js'
import { prisma } from './prisma.js'
import { ESTABLISHMENT_TYPES } from './validation.js'

// Search for establishments (POST /public/search and /public/search/pins).
// The client's position comes in the request body (never in the URL, which ends up in logs),
// is only used to calculate distances, and is never saved or written to a log.

export const SEARCH_PAGE_SIZE = 20
export const MAX_PINS = 300
export const DISTANCE_OPTIONS = [1, 3, 5, 10] as const

// "Melhor avaliação" sorts by the average shown on the card (1 decimal), so the list reads from the
// highest grade to the lowest. Only a business with very few reviews (up to FEW_REVIEWS) is held back:
// its average counts PRIOR_WEIGHT extra imaginary reviews of PRIOR_RATING (5,0 with 2 reviews sorts as
// 4,5; 5,0 with 1 as 4,3). The card still shows the real average. Ties: more reviews first.
// No reviews at all: last.
export const FEW_REVIEWS = 3
export const PRIOR_RATING = 4
export const PRIOR_WEIGHT = 2

const coordinatesSchema = z.object({
  latitude: z.number({ message: 'Latitude inválida' }).min(-90, 'Latitude inválida').max(90, 'Latitude inválida'),
  longitude: z.number({ message: 'Longitude inválida' }).min(-180, 'Longitude inválida').max(180, 'Longitude inválida'),
})

const priceSchema = z
  .number({ message: 'Preço inválido' })
  .int('Preço inválido')
  .min(0, 'Preço inválido')
  .max(10_000_000, 'Preço inválido')

const filtersShape = {
  /** Name of the establishment or of a service (accents don't matter) */
  q: z.string({ message: 'Busca inválida' }).trim().max(80, 'Use no máximo 80 caracteres').optional(),
  type: z.enum(ESTABLISHMENT_TYPES, { message: 'Tipo inválido' }).optional(),
  /** null or missing = any distance */
  maxKm: z
    .number({ message: 'Distância inválida' })
    .refine((km) => (DISTANCE_OPTIONS as readonly number[]).includes(km), 'Distância inválida')
    .nullish(),
  minPriceCents: priceSchema.optional(),
  maxPriceCents: priceSchema.optional(),
  sort: z.enum(['distance', 'price', 'rating'], { message: 'Ordem inválida' }).optional(),
  /** The phone's position, or the one the previous page answered */
  position: coordinatesSchema.optional(),
  /** Neighborhood or CEP typed by the client */
  place: z.string({ message: 'Local inválido' }).trim().max(100, 'Use no máximo 100 caracteres').optional(),
}

const checkPriceRange = (body: { minPriceCents?: number; maxPriceCents?: number }) =>
  body.minPriceCents === undefined || body.maxPriceCents === undefined || body.minPriceCents <= body.maxPriceCents

const priceRangeError = { message: 'O preço mínimo é maior que o máximo', path: ['minPriceCents'] }

export const searchBody = z
  .object({ ...filtersShape, page: z.number({ message: 'Página inválida' }).int().min(1).max(500).default(1) })
  .refine(checkPriceRange, priceRangeError)

export const pinsBody = z.object(filtersShape).refine(checkPriceRange, priceRangeError)

export type SearchFilters = z.infer<typeof pinsBody>
export type SortOrder = 'distance' | 'price' | 'rating'

export type SearchLocation = Coordinates & { source: 'device' | 'profile' | 'place' }

/** How finding the position went. placeNotFound / placeError: the typed place wasn't found / no answer. */
export type LocationOutcome = { location: SearchLocation | null; placeStatus?: 'not_found' | 'error' }

/**
 * Where to measure distances from, in this order: the phone's position; a typed neighborhood
 * or CEP (the client chose it on purpose); the CEP of the logged-in client's Profile address.
 * Nothing here is saved or logged.
 */
export async function resolveLocation(filters: SearchFilters, clientId: string | null): Promise<LocationOutcome> {
  if (filters.position) return { location: { ...filters.position, source: 'device' } }

  if (filters.place) {
    const result = await geocoding().geocodePlace(filters.place)
    if (result.status === 'found') return { location: { ...result.coordinates, source: 'place' } }
    return { location: null, placeStatus: result.status }
  }

  if (clientId) {
    const client = await prisma.user.findUnique({ where: { id: clientId }, select: { addressZipCode: true } })
    if (client?.addressZipCode) {
      const result = await geocoding().geocodeZipCode(client.addressZipCode)
      if (result.status === 'found') return { location: { ...result.coordinates, source: 'profile' } }
    }
  }

  return { location: null }
}

/** Without a position "mais perto" isn't possible, and the distance filter does nothing. */
export function effectiveOptions(filters: SearchFilters, location: Coordinates | null) {
  const sort: SortOrder = location ? (filters.sort ?? 'distance') : filters.sort === 'price' ? 'price' : 'rating'
  return { sort, maxKm: location ? (filters.maxKm ?? null) : null }
}

/** "salão%" typed by the client must match literally: % and _ are not wildcards. */
const likePattern = (text: string) => `%${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`

type Row = {
  name: string
  slug: string
  logo_url: string | null
  type: string | null
  neighborhood: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  is_demo: boolean
  price_cents: number | null
  rating_average: number | null
  rating_count: number
  distance_km: number | null
  total: number
}

/**
 * The establishments that match, already filtered and sorted. One query:
 * - only establishments with at least one active service that an active professional does;
 * - price = the cheapest matching service when searching for a service, otherwise the cheapest active one;
 * - distance with the Haversine formula (no database extension needed).
 */
function searchQuery(filters: SearchFilters, location: Coordinates | null, limit: number, offset: number, pinsOnly: boolean) {
  const { sort, maxKm } = effectiveOptions(filters, location)
  const pattern = filters.q ? likePattern(filters.q) : null

  const distance = location
    ? Prisma.sql`6371 * 2 * asin(sqrt(
        power(sin(radians(e.latitude - ${location.latitude}) / 2), 2)
        + cos(radians(${location.latitude})) * cos(radians(e.latitude))
        * power(sin(radians(e.longitude - ${location.longitude}) / 2), 2)
      ))`
    : Prisma.sql`NULL::double precision`

  const matchedPrice = pattern
    ? Prisma.sql`(SELECT MIN(a.price_cents) FROM active_services a
        WHERE a.establishment_id = e.id AND unaccent(lower(a.name)) LIKE unaccent(${pattern}::text))`
    : Prisma.sql`NULL::int`

  const conditions: Prisma.Sql[] = [Prisma.sql`EXISTS (SELECT 1 FROM active_services a WHERE a.establishment_id = e.id)`]
  if (filters.type) conditions.push(Prisma.sql`e.type = ${filters.type}::"EstablishmentType"`)
  if (pattern) {
    conditions.push(Prisma.sql`(unaccent(lower(e.name)) LIKE unaccent(${pattern}::text) OR EXISTS (
      SELECT 1 FROM active_services a
      WHERE a.establishment_id = e.id AND unaccent(lower(a.name)) LIKE unaccent(${pattern}::text)))`)
  }

  const outer: Prisma.Sql[] = [Prisma.sql`TRUE`]
  if (filters.minPriceCents !== undefined) outer.push(Prisma.sql`price_cents >= ${filters.minPriceCents}`)
  if (filters.maxPriceCents !== undefined) outer.push(Prisma.sql`price_cents <= ${filters.maxPriceCents}`)
  // No coordinates: no distance, so it leaves when there is a distance filter
  if (maxKm !== null) outer.push(Prisma.sql`distance_km <= ${maxKm}`)
  if (pinsOnly) outer.push(Prisma.sql`latitude IS NOT NULL`)

  // Ties always end by name and slug, so pages never repeat or skip anyone
  const orderBy = {
    distance: Prisma.sql`distance_km ASC NULLS LAST, rating_score DESC NULLS LAST, name ASC, slug ASC`,
    price: Prisma.sql`price_cents ASC, rating_score DESC NULLS LAST, name ASC, slug ASC`,
    rating: Prisma.sql`rating_score DESC NULLS LAST, rating_count DESC, name ASC, slug ASC`,
  }[sort]

  return Prisma.sql`
    WITH active_services AS (
      SELECT s.establishment_id, s.name, s.price_cents
      FROM services s
      WHERE s.active AND s.deleted_at IS NULL
        AND EXISTS (
          SELECT 1 FROM "_ProfessionalToService" ps
          JOIN professionals p ON p.id = ps."A"
          WHERE ps."B" = s.id AND p.active AND p.deleted_at IS NULL
        )
    ),
    matches AS (
      SELECT
        e.name, e.slug, e.logo_url, e.type::text AS type, e.neighborhood, e.city,
        e.latitude, e.longitude, e.is_demo,
        COALESCE(${matchedPrice},
          (SELECT MIN(a.price_cents) FROM active_services a WHERE a.establishment_id = e.id)) AS price_cents,
        (SELECT ROUND(AVG(r.rating)::numeric, 1)::double precision FROM reviews r WHERE r.establishment_id = e.id) AS rating_average,
        (SELECT COUNT(*)::int FROM reviews r WHERE r.establishment_id = e.id) AS rating_count,
        (SELECT CASE
            WHEN COUNT(*) = 0 THEN NULL
            WHEN COUNT(*) <= ${FEW_REVIEWS}::int
              THEN ROUND((${PRIOR_RATING * PRIOR_WEIGHT}::numeric + SUM(r.rating)) / (${PRIOR_WEIGHT}::int + COUNT(*)), 1)
            ELSE ROUND(AVG(r.rating)::numeric, 1)
          END::double precision
          FROM reviews r WHERE r.establishment_id = e.id) AS rating_score,
        ${distance} AS distance_km
      FROM establishments e
      WHERE ${Prisma.join(conditions, ' AND ')}
    )
    SELECT *, COUNT(*) OVER ()::int AS total
    FROM matches
    WHERE ${Prisma.join(outer, ' AND ')}
    ORDER BY ${orderBy}
    LIMIT ${limit} OFFSET ${offset}
  `
}

const roundKm = (km: number | null) => (km === null ? null : Math.round(km * 10) / 10)

/** One page of results (20), with what the list screen shows. Never CPF/CNPJ, phones or owner data. */
export async function searchEstablishments(filters: SearchFilters & { page: number }, location: Coordinates | null) {
  const offset = (filters.page - 1) * SEARCH_PAGE_SIZE
  const rows = await prisma.$queryRaw<Row[]>(searchQuery(filters, location, SEARCH_PAGE_SIZE, offset, false))
  const total = rows[0]?.total ?? (filters.page > 1 ? await countAll(filters, location) : 0)

  return {
    total,
    hasMore: offset + rows.length < total,
    results: rows.map((row) => ({
      name: row.name,
      slug: row.slug,
      logoUrl: row.logo_url,
      type: row.type,
      neighborhood: row.neighborhood,
      city: row.city,
      rating: { average: row.rating_average, count: row.rating_count },
      /** "a partir de" */
      fromPriceCents: row.price_cents,
      distanceKm: roundKm(row.distance_km),
      latitude: row.latitude,
      longitude: row.longitude,
      isDemo: row.is_demo,
    })),
  }
}

/** A page past the end has no rows to read the total from. */
async function countAll(filters: SearchFilters, location: Coordinates | null) {
  const rows = await prisma.$queryRaw<Row[]>(searchQuery(filters, location, 1, 0, false))
  return rows[0]?.total ?? 0
}

/** The same search for the Map: only what a pin (and its label) needs, up to 300, only those with coordinates. */
export async function searchPins(filters: SearchFilters, location: Coordinates | null) {
  const rows = await prisma.$queryRaw<Row[]>(searchQuery(filters, location, MAX_PINS, 0, true))
  return {
    total: rows[0]?.total ?? 0,
    pins: rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      type: row.type,
      latitude: row.latitude!,
      longitude: row.longitude!,
      /** For the label over the pin ("300 m"); null without a location */
      distanceKm: roundKm(row.distance_km),
      isDemo: row.is_demo,
    })),
  }
}
