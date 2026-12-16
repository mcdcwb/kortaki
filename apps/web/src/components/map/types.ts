// The map's own interface. Screens only know these types and <MapView>: the provider
// (today MapLibre GL JS + OpenStreetMap via OpenFreeMap) stays inside this folder, so switching to
// Google Maps means changing only the files here.

export type LatLng = { latitude: number; longitude: number }

/** A place shown as a pin (e.g. a business in the search). */
export type MapPoint = LatLng & { id: string; label: string }

export type MapViewProps = {
  /** Read by screen readers (e.g. "Mapa dos estabelecimentos") */
  label: string
  /** Pins. Tapping one calls onPointClick */
  points?: MapPoint[]
  /** The pin shown bigger (e.g. the one whose card is open) */
  selectedId?: string | null
  onPointClick?: (id: string) => void
  /** Tapping the map outside any pin (e.g. to close a card) */
  onMapClick?: () => void
  /** Where the map starts. Without it: the points (or Brazil) */
  center?: LatLng | null
  zoom?: number
  /** The person's own position (a dot, not a pin) */
  userLocation?: LatLng | null
  /**
   * A pin the person can move: dragging it or tapping the map puts it in a new place.
   * Used by the owner to mark the business. `editablePin: null` = no pin yet (tap to place).
   */
  editablePin?: LatLng | null
  onEditablePinMove?: (position: LatLng) => void
  className?: string
}

/** Things a screen can ask the map to do (through a ref). */
export type MapViewHandle = {
  /** Moves the view to a place (zoom optional) */
  centerOn: (position: LatLng, zoom?: number) => void
  /** Fits the view so every point (and the person's position) is visible */
  showAllPoints: () => void
}

/** Center of Brazil, when there is nothing to show yet */
export const BRAZIL_CENTER: LatLng = { latitude: -14.2, longitude: -51.9 }
export const BRAZIL_ZOOM = 4
/** Close enough to see the streets around a place */
export const STREET_ZOOM = 16
