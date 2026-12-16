import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// The part that draws the streets runs in a worker: its file comes with the build
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { useTheme } from '../../lib/theme'
import { BRAZIL_CENTER, BRAZIL_ZOOM, STREET_ZOOM, type LatLng, type MapViewHandle, type MapViewProps } from './types'

// The map, made with MapLibre GL JS. Streets from OpenStreetMap, served by the public
// OpenFreeMap (no key, commercial use allowed): "positron" in the light theme, "dark" in
// the dark one (switches with the app's theme). Both credits are always shown.
// The public OpenFreeMap lives on donations and may change: the way out is hosting our own
// copy or switching this folder to another provider (README).

maplibregl.setWorkerUrl(workerUrl)

const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const

// The credits (OpenFreeMap, OpenMapTiles and OpenStreetMap) come with the map data itself
// and are always shown, open (compact: false)

const toLngLat = (p: LatLng): [number, number] => [p.longitude, p.latitude]
const fromLngLat = (p: maplibregl.LngLat): LatLng => ({ latitude: p.lat, longitude: p.lng })

/** Pins are drawn with CSS (index.css, .k-map-*), in the app's named colors. */
function pinElement(label: string, selected: boolean, onActivate?: () => void) {
  const el = document.createElement('div')
  const size = selected ? 36 : 28
  el.style.width = `${size}px`
  el.style.height = `${size}px`
  el.innerHTML = `<span class="k-map-pin${selected ? ' k-map-pin--selected' : ''}"></span>`
  el.setAttribute('aria-label', label)
  el.title = label
  if (onActivate) {
    el.setAttribute('role', 'button')
    el.tabIndex = 0
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      onActivate()
    })
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onActivate()
      }
    })
  }
  return el
}

function userElement() {
  const el = document.createElement('div')
  el.style.width = '18px'
  el.style.height = '18px'
  el.innerHTML = '<span class="k-map-me"></span>'
  el.setAttribute('aria-label', 'Sua posição')
  return el
}

export default function MapLibreMap({
  label,
  points,
  selectedId,
  onPointClick,
  onMapClick,
  center,
  zoom,
  userLocation,
  editablePin,
  onEditablePinMove,
  className = '',
  ref,
}: MapViewProps & { ref?: Ref<MapViewHandle> }) {
  const { theme } = useTheme()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const pointMarkersRef = useRef<maplibregl.Marker[]>([])
  const userMarkerRef = useRef<maplibregl.Marker | null>(null)
  const pinRef = useRef<maplibregl.Marker | null>(null)
  const themeRef = useRef(theme)

  // The latest callbacks, without re-creating the map
  const callbacks = useRef({ onPointClick, onMapClick, onEditablePinMove })
  callbacks.current = { onPointClick, onMapClick, onEditablePinMove }
  const allPositions = useRef<LatLng[]>([])

  // ─── Create once ───
  useEffect(() => {
    const start = center ?? editablePin ?? (points?.length ? points[0] : null)
    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: STYLES[themeRef.current],
      center: toLngLat(start ?? BRAZIL_CENTER),
      zoom: zoom ?? (start ? STREET_ZOOM : BRAZIL_ZOOM),
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left')
    // Always open (not the small "i"): the credits must stay visible
    map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-right')

    map.on('click', (e) => {
      const { onEditablePinMove: move, onMapClick: click } = callbacks.current
      if (move) move(fromLngLat(e.lngLat))
      click?.()
    })

    // The map's box can change size (e.g. a sheet opening): redraw to fill it
    const observer = new ResizeObserver(() => map.resize())
    observer.observe(containerRef.current!)

    mapRef.current = map
    return () => {
      observer.disconnect()
      map.remove()
      // The markers went away with the map (React may create it again, e.g. in development)
      mapRef.current = null
      pointMarkersRef.current = []
      pinRef.current = null
      userMarkerRef.current = null
    }
    // Only on mount: the effects below follow the props
  }, [])

  // ─── Light/dark streets (markers are not part of the style: they stay) ───
  useEffect(() => {
    if (themeRef.current === theme) return
    themeRef.current = theme
    mapRef.current?.setStyle(STYLES[theme])
  }, [theme])

  // ─── Pins ───
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    for (const marker of pointMarkersRef.current) marker.remove()
    pointMarkersRef.current = (points ?? []).map((point) => {
      const selected = point.id === selectedId
      const el = pinElement(point.label, selected, () => callbacks.current.onPointClick?.(point.id))
      if (selected) el.style.zIndex = '1'
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(toLngLat(point)).addTo(map)
    })
  }, [points, selectedId])

  // ─── The person's position ───
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    userMarkerRef.current?.remove()
    userMarkerRef.current = userLocation
      ? new maplibregl.Marker({ element: userElement(), anchor: 'center' }).setLngLat(toLngLat(userLocation)).addTo(map)
      : null
  }, [userLocation])

  // ─── The pin the owner moves ───
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!editablePin) {
      pinRef.current?.remove()
      pinRef.current = null
      return
    }
    if (pinRef.current) {
      pinRef.current.setLngLat(toLngLat(editablePin))
      return
    }
    const el = pinElement('Posição do estabelecimento. Arraste para corrigir', true)
    el.style.cursor = 'grab'
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom', draggable: true })
      .setLngLat(toLngLat(editablePin))
      .addTo(map)
    marker.on('dragend', () => callbacks.current.onEditablePinMove?.(fromLngLat(marker.getLngLat())))
    pinRef.current = marker
  }, [editablePin])

  allPositions.current = [...(points ?? []), ...(userLocation ? [userLocation] : [])]

  useImperativeHandle(ref, () => ({
    centerOn: (position, z) => mapRef.current?.easeTo({ center: toLngLat(position), zoom: z ?? mapRef.current.getZoom() }),
    showAllPoints: () => {
      const map = mapRef.current
      const positions = allPositions.current
      if (!map || positions.length === 0) return
      if (positions.length === 1) {
        map.easeTo({ center: toLngLat(positions[0]!), zoom: STREET_ZOOM - 2 })
        return
      }
      const bounds = new maplibregl.LngLatBounds()
      for (const p of positions) bounds.extend(toLngLat(p))
      map.fitBounds(bounds, { padding: 40, maxZoom: STREET_ZOOM })
    },
  }))

  return <div ref={containerRef} role="region" aria-label={label} className={`k-map ${className}`} />
}
