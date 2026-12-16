import { addressKey, geocoding, type Coordinates, type GeocodeAddress } from './geocoding.js'

/** How the last lookup went, for the owner's screen (null = nothing was looked up). */
export type GeocodingOutcome = 'found' | 'not_found' | 'error' | null

type LocationColumns = { latitude: number | null; longitude: number | null; geocodedAddress: string | null }

/**
 * The business's position after saving `address`.
 * - Pin placed by the owner: it wins (and counts as the position of this address).
 * - Same address as the last lookup: nothing changes (Nominatim is not asked again).
 * - New address: looked up. Not found: no position (the owner marks it on the map);
 *   no answer: no position, and the next save tries again.
 * `data` null = keep the current columns.
 */
export async function locationFor(
  address: GeocodeAddress,
  currentKey: string | null,
  pin?: Coordinates,
): Promise<{ data: LocationColumns | null; geocoding: GeocodingOutcome }> {
  const key = addressKey(address)

  if (pin) return { data: { ...pin, geocodedAddress: key }, geocoding: null }
  if (!key || key === currentKey) return { data: null, geocoding: null }

  const result = await geocoding().geocodeAddress(address)
  if (result.status === 'found') return { data: { ...result.coordinates, geocodedAddress: key }, geocoding: 'found' }
  if (result.status === 'not_found') return { data: { latitude: null, longitude: null, geocodedAddress: key }, geocoding: 'not_found' }
  return { data: { latitude: null, longitude: null, geocodedAddress: null }, geocoding: 'error' }
}
