import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { CENTRO, type Ciudad } from './data'
import { exposicion, FRANJAS } from './sim'

export type Capas = { franjas: boolean; simulacion: boolean; agua: boolean; original: boolean; servicios: boolean; barrios: boolean; terraplenes: boolean }

maplibregl.setWorkerUrl(workerUrl)

type Props = {
  ciudad: Ciudad
  capas: Capas
  altura: number
  opacidad: number
  foco: [number, number] | null
  onClick: (p: [number, number]) => void
}

const ICONOS: Record<string, string> = { hospital: '#e5484d', clinic: '#f76b9c', police: '#3b6fd4', fire_station: '#f5851f' }

export default function MapView({ ciudad, capas, altura, opacidad, foco, onClick }: Props) {
  const div = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const marca = useRef<maplibregl.Marker | null>(null)
  const click = useRef(onClick)
  click.current = onClick
  const [listo, setListo] = useState(false)

  useEffect(() => {
    const m = new maplibregl.Map({
      container: div.current!,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: CENTRO.Formosa,
      zoom: 12,
      attributionControl: { compact: true, customAttribution: 'Cotas: GEOFOR · Datos © OpenStreetMap' },
    })
    mapa.current = m
    // En celular el panel ocupa la mitad inferior: centra el mapa en la parte visible
    if (innerWidth < 900) m.setPadding({ top: 0, left: 0, right: 0, bottom: div.current!.clientHeight * 0.55 })
    m.addControl(new maplibregl.NavigationControl(), 'top-right')
    m.addControl(new maplibregl.FullscreenControl(), 'top-right')
    m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right')
    m.addControl(new maplibregl.ScaleControl(), 'bottom-left')

    m.on('load', async () => {
      const corners = await fetch('./data/geofor.json').then((r) => r.json())
      m.addSource('original', { type: 'image', url: './data/geofor.jpg', coordinates: corners.coordinates })
      for (const n of ['zonas', 'agua', 'servicios', 'barrios', 'terraplenes'])
        m.addSource(n, { type: 'geojson', data: `./data/${n}.geojson` })

      const colorClase = ['match', ['get', 'clase'], ...FRANJAS.flatMap((f) => [f.clase, f.color]), '#888'] as unknown as ExpressionSpecification
      m.addLayer({ id: 'franjas', type: 'fill', source: 'zonas', paint: { 'fill-color': colorClase, 'fill-opacity': 0.6 } })
      m.addLayer({ id: 'agua', type: 'fill', source: 'agua', paint: { 'fill-color': '#3f7fc4', 'fill-opacity': 0.75 } })
      m.addLayer({ id: 'simulacion', type: 'fill', source: 'zonas', paint: { 'fill-color': '#1746c9', 'fill-opacity': 0 } })
      m.addLayer({ id: 'simulacion-borde', type: 'line', source: 'zonas', paint: { 'line-color': '#0a1f66', 'line-width': 1.2, 'line-dasharray': [2, 1], 'line-opacity': 0 } })
      m.addLayer({ id: 'original', type: 'raster', source: 'original', paint: { 'raster-opacity': 0.8 } })
      m.addLayer({ id: 'terraplenes', type: 'line', source: 'terraplenes', paint: { 'line-color': '#5b3a1a', 'line-width': 4 } })
      m.addLayer({ id: 'barrios', type: 'symbol', source: 'barrios', minzoom: 12.5,
        layout: { 'text-field': ['get', 'nombre'], 'text-font': ['Noto Sans Bold'], 'text-size': 11 },
        paint: { 'text-color': '#111', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'servicios', type: 'circle', source: 'servicios', paint: {
        'circle-radius': 6, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff',
        'circle-color': ['match', ['get', 'tipo'], ...Object.entries(ICONOS).flat(), '#666'] as unknown as ExpressionSpecification } })
      setListo(true)
    })
    m.on('click', (e) => {
      marca.current?.remove()
      marca.current = new maplibregl.Marker({ color: '#0b1d33' }).setLngLat(e.lngLat).addTo(m)
      click.current([e.lngLat.lng, e.lngLat.lat])
    })
    return () => m.remove()
  }, [])

  useEffect(() => { mapa.current?.flyTo({ center: CENTRO[ciudad], zoom: ciudad === 'Formosa' ? 12 : 13 }) }, [ciudad])
  useEffect(() => { if (foco) mapa.current?.flyTo({ center: foco, zoom: 15 }) }, [foco])

  useEffect(() => {
    const m = mapa.current
    if (!m || !listo) return
    for (const [id, visible] of Object.entries(capas)) {
      m.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
      if (id === 'simulacion') m.setLayoutProperty('simulacion-borde', 'visibility', visible ? 'visible' : 'none')
    }
    const porClase = (bajo: number, parcial: number) => ['match', ['get', 'clase'],
      ...FRANJAS.flatMap((f) => [f.clase, { bajo, parcial, sobre: 0 }[exposicion(f.clase, altura)]]), 0] as unknown as ExpressionSpecification
    m.setPaintProperty('simulacion', 'fill-opacity', porClase(0.65, 0.28))
    m.setPaintProperty('simulacion-borde', 'line-opacity', porClase(1, 0.6))
    m.setPaintProperty('original', 'raster-opacity', opacidad)
  }, [listo, capas, altura, opacidad])

  // Fuerza la lectura de las fuentes si el navegador volvió a tener conexión
  useEffect(() => {
    const f = () => (mapa.current?.getSource('servicios') as GeoJSONSource | undefined)?.setData('./data/servicios.geojson')
    addEventListener('online', f)
    return () => removeEventListener('online', f)
  }, [])

  return <div ref={div} className="mapa" aria-label="Mapa interactivo" />
}
