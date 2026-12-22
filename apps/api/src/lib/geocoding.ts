import { env } from '../env.js'

// Turns an address (or a CEP) into a position on the map. Only the API does this,
// never the browser.
// - Nominatim (OpenStreetMap), following its usage rules: at most 1 request per second
//   for the whole app, the app identified in every request, and results kept for a while
//   (the same address is never asked twice in a row).
// - BrasilAPI (CEP v2): sometimes brings the position of a CEP. For a CEP it is tried first.
// Nothing here is saved in the database or written to the logs (a client's CEP is private).

export type Coordinates = { latitude: number; longitude: number }

/** found: the position. not_found: the service answered, but doesn't know the place. error: no answer. */
export type GeocodeResult = { status: 'found'; coordinates: Coordinates } | { status: 'not_found' } | { status: 'error' }

export type GeocodeAddress = {
  zipCode: string | null
  street: string | null
  number: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
}

export type GeocodingApi = {
  /** A business's address: street with number, then without it, then the CEP. */
  geocodeAddress(address: GeocodeAddress): Promise<GeocodeResult>
  /** A CEP (8 digits): BrasilAPI first, then Nominatim. */
  geocodeZipCode(zipCode: string): Promise<GeocodeResult>
  /** What a client typed in the search: a CEP (as above) or a neighborhood/city name (Nominatim). */
  geocodePlace(text: string): Promise<GeocodeResult>
}

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const BRASILAPI_URL = 'https://brasilapi.com.br/api/cep/v2'
const TIMEOUT_MS = 5000
/** A little more than 1 second between two Nominatim requests */
const NOMINATIM_INTERVAL_MS = 1100
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_MAX = 500

export const USER_AGENT = `Kortaki/1.0 (+https://github.com/mcdcwb/kortaki${
  env.NOMINATIM_CONTACT ? `; ${env.NOMINATIM_CONTACT}` : ''
})`

// ─── 1 request per second (Nominatim) ────────────────────

let queue: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0

/** Runs `task` after the ones before it, at least NOMINATIM_INTERVAL_MS after the previous one. */
function throttled<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastRequestAt + NOMINATIM_INTERVAL_MS - Date.now()
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    lastRequestAt = Date.now()
    return task()
  })
  queue = run.catch(() => {})
  return run
}

// ─── Results kept in memory (never in the database) ──────

const cache = new Map<string, { result: GeocodeResult; expiresAt: number }>()

async function cached(key: string, lookup: () => Promise<GeocodeResult>): Promise<GeocodeResult> {
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) return hit.result

  const result = await lookup()
  // An error is not kept: the next try asks again
  if (result.status !== 'error') {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
    cache.set(key, { result, expiresAt: Date.now() + CACHE_TTL_MS })
  }
  return result
}

// ─── The services ────────────────────────────────────────

const toNumber = (value: unknown) => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(n) ? n : null
}

function coordinatesOf(lat: unknown, lng: unknown): Coordinates | null {
  const latitude = toNumber(lat)
  const longitude = toNumber(lng)
  if (latitude === null || longitude === null) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  if (latitude === 0 && longitude === 0) return null
  return { latitude, longitude }
}

/** Only the kind of error goes to the log, never the address or CEP. */
function logError(service: string, error: unknown) {
  const kind = error instanceof Error ? error.name : 'erro'
  console.warn(`[geocoding] ${service} não respondeu (${kind})`)
}

async function nominatim(params: Record<string, string>): Promise<GeocodeResult> {
  const query = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'br', ...params })
  if (env.NOMINATIM_CONTACT?.includes('@')) query.set('email', env.NOMINATIM_CONTACT)

  return cached(`nominatim:${query}`, () =>
    throttled(async () => {
      try {
        const res = await fetch(`${NOMINATIM_URL}?${query}`, {
          headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-BR' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const [first] = (await res.json()) as { lat?: string; lon?: string }[]
        const coordinates = first && coordinatesOf(first.lat, first.lon)
        return coordinates ? { status: 'found', coordinates } : { status: 'not_found' }
      } catch (error) {
        logError('Nominatim', error)
        return { status: 'error' }
      }
    }),
  )
}

async function brasilApi(zipCode: string): Promise<GeocodeResult> {
  return cached(`brasilapi:${zipCode}`, async () => {
    try {
      const res = await fetch(`${BRASILAPI_URL}/${zipCode}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (res.status === 404) return { status: 'not_found' }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = (await res.json()) as { location?: { coordinates?: { latitude?: unknown; longitude?: unknown } } }
      const coordinates = coordinatesOf(body.location?.coordinates?.latitude, body.location?.coordinates?.longitude)
      return coordinates ? { status: 'found', coordinates } : { status: 'not_found' }
    } catch (error) {
      logError('BrasilAPI', error)
      return { status: 'error' }
    }
  })
}

/** Tries each lookup in order. The first "found" wins; "error" only if none of them answered. */
async function firstFound(lookups: (() => Promise<GeocodeResult>)[]): Promise<GeocodeResult> {
  let answered = false
  for (const lookup of lookups) {
    const result = await lookup()
    if (result.status === 'found') return result
    if (result.status === 'not_found') answered = true
  }
  return answered ? { status: 'not_found' } : { status: 'error' }
}

const cleanZip = (zipCode: string | null) => (zipCode ?? '').replace(/\D/g, '')

const realApi: GeocodingApi = {
  geocodeAddress(a) {
    const place = { city: a.city ?? '', state: a.state ?? '', country: 'Brasil' }
    const zipCode = cleanZip(a.zipCode)
    const lookups: (() => Promise<GeocodeResult>)[] = []
    if (a.street && a.number && /\d/.test(a.number)) {
      lookups.push(() => nominatim({ ...place, street: `${a.number} ${a.street}` }))
    }
    if (a.street) lookups.push(() => nominatim({ ...place, street: a.street! }))
    if (zipCode.length === 8) lookups.push(() => brasilApi(zipCode))
    return firstFound(lookups)
  },

  geocodeZipCode(zipCode) {
    const digits = cleanZip(zipCode)
    if (digits.length !== 8) return Promise.resolve({ status: 'not_found' })
    return firstFound([
      () => brasilApi(digits),
      () => nominatim({ postalcode: `${digits.slice(0, 5)}-${digits.slice(5)}`, country: 'Brasil' }),
    ])
  },

  geocodePlace(text) {
    const place = text.trim().replace(/\s+/g, ' ')
    if (/^\d{5}-?\d{3}$/.test(place)) return realApi.geocodeZipCode(place)
    if (place.length < 2) return Promise.resolve({ status: 'not_found' })
    return nominatim({ q: place })
  },
}

let current: GeocodingApi = realApi

export const geocoding = (): GeocodingApi => current

/** Tests replace the real services (nothing is sent to the internet). No argument = back to the real ones. */
export function setGeocodingApi(fake?: GeocodingApi) {
  current = fake ?? realApi
}

// ─── When to look up again ───────────────────────────────

/**
 * What the position depends on, as one text: CEP, street, number, neighborhood, city and state
 * (the complement doesn't move the pin). The position is only looked up again when this changes.
 */
export function addressKey(a: GeocodeAddress): string | null {
  const parts = [cleanZip(a.zipCode), a.street, a.number, a.neighborhood, a.city, a.state].map((p) =>
    (p ?? '').trim().toLowerCase().replace(/\s+/g, ' '),
  )
  if (!parts[1] || !parts[4]) return null // without street and city there is nothing to look up
  return parts.join('|')
}
