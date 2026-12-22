import { useSyncExternalStore } from 'react'
import { EMPTY_FILTERS, type Coordinates, type LocationChoice, type SearchFilters } from './search'

// What the "Buscar" screen remembers while the app is open (open a business, come back:
// the same search). Only in memory: the position is never saved on the phone.

type SearchState = {
  filters: SearchFilters
  location: LocationChoice
  /** false until the screen picks where to start from (phone already allowed, Profile or nothing) */
  locationDecided: boolean
  view: SearchView
}

export type SearchView = 'list' | 'map'

let state: SearchState = { filters: EMPTY_FILTERS, location: { kind: 'none' }, locationDecided: false, view: 'list' }
const listeners = new Set<() => void>()

function set(change: Partial<SearchState>) {
  state = { ...state, ...change }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Module-level (stable) functions: safe to use in effects
const setFilters = (filters: Partial<SearchFilters>) => {
  const next = { ...state.filters, ...filters }
  const changed = (Object.keys(next) as (keyof SearchFilters)[]).some((k) => next[k] !== state.filters[k])
  if (changed) set({ filters: next })
}
const clearFilters = () => set({ filters: { ...EMPTY_FILTERS, q: state.filters.q } })
const setLocation = (location: LocationChoice) => set({ location, locationDecided: true })
const setView = (view: SearchView) => set({ view })

export function useSearchState() {
  const current = useSyncExternalStore(subscribe, () => state)
  return { ...current, setFilters, clearFilters, setLocation, setView }
}

/** Logging out forgets the search (the next person on the phone starts clean). */
export function resetSearchState() {
  set({ filters: EMPTY_FILTERS, location: { kind: 'none' }, locationDecided: false, view: 'list' })
}

export type DevicePositionError = 'denied' | 'unavailable'

/** The phone's position. Rejects with "denied" (no permission) or "unavailable". */
export function getDevicePosition(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject('unavailable' satisfies DevicePositionError)
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      (error) => reject((error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable') satisfies DevicePositionError),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
    )
  })
}

/** true when the person already allowed the position before (no question pops up). */
export async function devicePositionAllowed(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' })
    return status?.state === 'granted'
  } catch {
    return false
  }
}
