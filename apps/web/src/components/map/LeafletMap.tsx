import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { useTheme } from '../../lib/theme'
import { BRAZIL_CENTER, BRAZIL_ZOOM, STREET_ZOOM, type LatLng, type MapViewHandle, type MapViewProps } from './types'

// The map, made with Leaflet. Streets from OpenStreetMap, drawn by CARTO:
// Positron in the light theme, Dark Matter in the dark one (switches with the app's theme).
// Both credits are required and always shown.
// CARTO asks for a key (VITE_CARTO_KEY, free). Its free plan for non-commercial use doesn't
// cover a commercial app: switch plan or provider before any commercial use (README).

const CARTO_KEY = import.meta.env.VITE_CARTO_KEY?.trim() ?? ''
const tileUrl = (style: 'light_all' | 'dark_all') =>
  `https://{s}.basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CARTO_KEY)}`
const TILES = { light: tileUrl('light_all'), dark: tileUrl('dark_all') } as const

if (!CARTO_KEY) console.warn('[mapa] VITE_CARTO_KEY vazia: o CARTO mostra "API KEY REQUIRED" no lugar das ruas')

const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors ' +
  '&copy; <a href="https://carto.com/attribution/" target="_blank" rel="noreferrer">CARTO</a>'

const toLeaflet = (p: LatLng): L.LatLngTuple => [p.latitude, p.longitude]
const fromLeaflet = (p: L.LatLng): LatLng => ({ latitude: p.lat, longitude: p.lng })

/** Pins are drawn with CSS (index.css, .k-map-*), in the app's named colors. */
const pinIcon = (selected: boolean) =>
  L.divIcon({
    className: '',
    html: `<span class="k-map-pin${selected ? ' k-map-pin--selected' : ''}"></span>`,
    iconSize: selected ? [36, 36] : [28, 28],
    iconAnchor: selected ? [18, 36] : [14, 28],
  })

const userIcon = L.divIcon({ className: '', html: '<span class="k-map-me"></span>', iconSize: [18, 18], iconAnchor: [9, 9] })

export default function LeafletMap({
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
  const mapRef = useRef<L.Map | null>(null)
  const tilesRef = useRef<L.TileLayer | null>(null)
  const pointsLayerRef = useRef<L.LayerGroup | null>(null)
  const userMarkerRef = useRef<L.Marker | null>(null)
  const pinRef = useRef<L.Marker | null>(null)

  // The latest callbacks, without re-creating the map
  const callbacks = useRef({ onPointClick, onMapClick, onEditablePinMove })
  callbacks.current = { onPointClick, onMapClick, onEditablePinMove }
  const allPositions = useRef<LatLng[]>([])

  // ─── Create once ───
  useEffect(() => {
    const map = L.map(containerRef.current!, { zoomControl: true, attributionControl: true })
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>')
    const start = center ?? editablePin ?? (points?.length ? points[0] : null)
    map.setView(toLeaflet(start ?? BRAZIL_CENTER), zoom ?? (start ? STREET_ZOOM : BRAZIL_ZOOM))
    tilesRef.current = L.tileLayer(TILES[theme], {
      attribution: ATTRIBUTION,
      subdomains: 'abcd',
      maxNativeZoom: 18,
      maxZoom: 20,
    }).addTo(map)
    pointsLayerRef.current = L.layerGroup().addTo(map)

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { onEditablePinMove: move, onMapClick: click } = callbacks.current
      if (move) move(fromLeaflet(e.latlng))
      click?.()
    })

    // The map's box can change size (e.g. a sheet opening): redraw to fill it
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(containerRef.current!)

    mapRef.current = map
    return () => {
      observer.disconnect()
      map.remove()
      // The markers went away with the map (React may create it again, e.g. in development)
      mapRef.current = null
      pinRef.current = null
      userMarkerRef.current = null
    }
    // Only on mount: the effects below follow the props
  }, [])

  // ─── Light/dark streets ───
  useEffect(() => {
    tilesRef.current?.setUrl(TILES[theme])
  }, [theme])

  // ─── Pins ───
  useEffect(() => {
    const layer = pointsLayerRef.current
    if (!layer) return
    layer.clearLayers()
    for (const point of points ?? []) {
      const selected = point.id === selectedId
      L.marker(toLeaflet(point), {
        icon: pinIcon(selected),
        title: point.label,
        alt: point.label,
        keyboard: true,
        zIndexOffset: selected ? 1000 : 0,
      })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          callbacks.current.onPointClick?.(point.id)
        })
        .addTo(layer)
    }
  }, [points, selectedId])

  // ─── The person's position ───
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    userMarkerRef.current?.remove()
    userMarkerRef.current = userLocation
      ? L.marker(toLeaflet(userLocation), { icon: userIcon, interactive: false, keyboard: false }).addTo(map)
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
      pinRef.current.setLatLng(toLeaflet(editablePin))
      return
    }
    const marker = L.marker(toLeaflet(editablePin), {
      icon: pinIcon(true),
      draggable: true,
      autoPan: true,
      title: 'Arraste para corrigir a posição',
      alt: 'Posição do estabelecimento',
    }).addTo(map)
    marker.on('dragend', () => callbacks.current.onEditablePinMove?.(fromLeaflet(marker.getLatLng())))
    pinRef.current = marker
  }, [editablePin])

  allPositions.current = [...(points ?? []), ...(userLocation ? [userLocation] : [])]

  useImperativeHandle(ref, () => ({
    centerOn: (position, z) => mapRef.current?.setView(toLeaflet(position), z ?? mapRef.current.getZoom()),
    showAllPoints: () => {
      const map = mapRef.current
      const positions = allPositions.current
      if (!map || positions.length === 0) return
      if (positions.length === 1) map.setView(toLeaflet(positions[0]!), STREET_ZOOM - 2)
      else map.fitBounds(L.latLngBounds(positions.map(toLeaflet)), { padding: [40, 40], maxZoom: STREET_ZOOM })
    },
  }))

  return <div ref={containerRef} role="region" aria-label={label} className={`k-map ${className}`} />
}
