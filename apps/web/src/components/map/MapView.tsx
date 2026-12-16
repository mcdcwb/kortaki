import { lazy, Suspense } from 'react'
import type { MapViewHandle, MapViewProps } from './types'

export type { LatLng, MapPoint, MapViewHandle, MapViewProps } from './types'
export { BRAZIL_CENTER, BRAZIL_ZOOM, STREET_ZOOM } from './types'

// The map library only loads when a map appears: the rest of the app stays light.
const MapLibreMap = lazy(() => import('./MapLibreMap'))

/** The app's map. See types.ts for what it can do. */
export function MapView(props: MapViewProps & { ref?: React.Ref<MapViewHandle> }) {
  return (
    <Suspense fallback={<div className={`animate-pulse bg-muted ${props.className ?? ''}`} aria-label={props.label} />}>
      <MapLibreMap {...props} />
    </Suspense>
  )
}
