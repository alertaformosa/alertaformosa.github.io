import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { CENTRO, fmtFecha, type Ciudad } from './data'
import { CATEGORIAS, ESTADOS_CENTRO, type Centro, type Reporte } from './backend'
import { GFM_CREDITO, teselas } from './gfm'
import type { Vigilado } from './sim'
import { BORDE_FRANJA, SERVICIOS } from './estilos'
import { distanciaKm, exposicion, FRANJAS } from './sim'

export type Capas = { franjas: boolean; simulacion: boolean; agua: boolean; inundacion: boolean; alertas: boolean; original: boolean; servicios: boolean; barrios: boolean; terraplenes: boolean }

maplibregl.setWorkerUrl(workerUrl)

type Props = {
  ciudad: Ciudad
  capas: Capas
  altura: number
  opacidad: number
  foco: [number, number] | null
  onClick: (p: [number, number]) => void
  reportes: Reporte[]
  centros: Centro[]
  satelite: boolean
  fechaAgua: string | undefined
  vigilados: Vigilado[]
}

/** Capas del mapa que controla cada interruptor. */
const GRUPOS: Record<keyof Capas, string[]> = {
  franjas: ['franjas', 'franjas-borde'],
  simulacion: ['simulacion', 'simulacion-borde'],
  agua: ['agua'],
  inundacion: ['inundacion'],
  alertas: [], // son marcadores, no capas del mapa
  original: ['original'],
  servicios: ['servicios', 'servicios-letra'],
  barrios: ['barrios'],
  terraplenes: ['terraplenes'],
}

// Arma la ficha con nodos de texto: los nombres vienen de OpenStreetMap y no se interpretan como HTML
function ficha(p: Record<string, string>, [lon, lat]: number[]) {
  const div = document.createElement('div')
  div.className = 'ficha'
  const nodo = (tag: string, texto: string, href?: string) => {
    const e = div.appendChild(document.createElement(tag))
    e.textContent = texto
    if (href) { e.setAttribute('href', href); e.setAttribute('target', '_blank'); e.setAttribute('rel', 'noreferrer') }
  }
  nodo('strong', p.nombre)
  nodo('span', SERVICIOS[p.tipo]?.nombre ?? '')
  if (p.telefono) nodo('a', p.telefono.split(';')[0], `tel:${p.telefono.split(';')[0]}`)
  nodo('a', 'Cómo llegar', `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`)
  return div
}

export default function MapView({ ciudad, capas, altura, opacidad, foco, onClick, reportes, centros, satelite, fechaAgua, vigilados }: Props) {
  const callesBase = useRef<string[]>([])
  const div = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const marca = useRef<maplibregl.Marker | null>(null)
  const click = useRef(onClick)
  click.current = onClick
  // Un solo globo a la vez: el que se abre cierra el anterior
  const abierto = useRef<maplibregl.Popup | null>(null)
  const unico = (globo: maplibregl.Popup) => globo.on('open', () => {
    if (abierto.current !== globo) abierto.current?.remove()
    abierto.current = globo
  })
  const avisados = useRef<{ punto: [number, number]; marcador: maplibregl.Marker }[]>([])
  const [listo, setListo] = useState(false)

  useEffect(() => {
    const movil = innerWidth < 900
    const m = new maplibregl.Map({
      container: div.current!,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: CENTRO.Formosa,
      zoom: movil ? 11.4 : 12,
      attributionControl: { compact: true, customAttribution: 'Cotas: GEOFOR · Datos © OpenStreetMap · Barrios: Wikimapia CC BY-SA' },
    })
    mapa.current = m
    // En celular se usa el gesto de pellizco: menos botones tapando el mapa
    if (!movil) m.addControl(new maplibregl.NavigationControl(), 'top-right')
    m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right')
    m.addControl(new maplibregl.FullscreenControl({ container: div.current!.parentElement! }), 'top-right')
    m.addControl(new maplibregl.ScaleControl(), 'bottom-left')
    const tamano = new ResizeObserver(() => m.resize())
    tamano.observe(div.current!)

    m.on('load', async () => {
      const corners = await fetch('./data/geofor.json').then((r) => r.json())
      m.addSource('original', { type: 'image', url: './data/geofor.jpg', coordinates: corners.coordinates })
      for (const n of ['zonas', 'servicios', 'barrios', 'terraplenes'])
        m.addSource(n, { type: 'geojson', data: `./data/${n}.geojson` })

      const base = m.getStyle().layers
      for (const l of base) if (/^(poi|label_other)/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none')
      // Los colores van debajo de las calles para que se puedan leer
      const calles = base.find((l) => /^(tunnel|road|bridge)/.test(l.id))?.id

      callesBase.current = base.filter((l) => l.type !== 'symbol' && /^(tunnel|road|bridge)/.test(l.id)).map((l) => l.id)
      m.addSource('satelite', { type: 'raster', tileSize: 256, maxzoom: 18,
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics' })
      m.addLayer({ id: 'satelite', type: 'raster', source: 'satelite', layout: { visibility: 'none' } }, calles)

      const porFranja = (colores: string[]) =>
        ['match', ['get', 'clase'], ...FRANJAS.flatMap((f, i) => [f.clase, colores[i]]), '#888'] as unknown as ExpressionSpecification
      m.addLayer({ id: 'franjas', type: 'fill', source: 'zonas', paint: { 'fill-color': porFranja(FRANJAS.map((f) => f.color)), 'fill-opacity': 0.72 } }, calles)
      m.addLayer({ id: 'franjas-borde', type: 'line', source: 'zonas', paint: { 'line-color': porFranja(BORDE_FRANJA), 'line-width': 1 } }, calles)
      m.addLayer({ id: 'simulacion', type: 'fill', source: 'zonas', paint: { 'fill-color': '#1746c9', 'fill-opacity': 0 } }, calles)
      m.addLayer({ id: 'simulacion-borde', type: 'line', source: 'zonas', paint: { 'line-color': '#0a1f66', 'line-width': 1.6, 'line-dasharray': [2, 1], 'line-opacity': 0 } })
      m.addLayer({ id: 'original', type: 'raster', source: 'original', paint: { 'raster-opacity': 0.8 } })
      m.addLayer({ id: 'terraplenes', type: 'line', source: 'terraplenes', paint: { 'line-color': '#5b3a1a', 'line-width': 4 } })
      m.addLayer({ id: 'barrios', type: 'symbol', source: 'barrios', minzoom: 12,
        layout: { 'text-field': ['get', 'nombre'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 15, 14], 'text-padding': 4 },
        paint: { 'text-color': '#14233a', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } })
      const porTipo = (v: (s: (typeof SERVICIOS)[string]) => string) =>
        ['match', ['get', 'tipo'], ...Object.entries(SERVICIOS).flatMap(([k, s]) => [k, v(s)]), v({ color: '#666', letra: '•', nombre: '' })] as unknown as ExpressionSpecification
      m.addLayer({ id: 'servicios', type: 'circle', source: 'servicios', paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 7, 15, 12], 'circle-stroke-width': 1.5, 'circle-stroke-color': '#fff',
        'circle-color': porTipo((s) => s.color) } })
      m.addLayer({ id: 'servicios-letra', type: 'symbol', source: 'servicios', layout: {
        'text-field': porTipo((s) => s.letra), 'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 9, 15, 14], 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': '#fff' } })

      m.on('click', 'servicios', (e) => {
        const f = e.features?.[0]
        if (!f || f.geometry.type !== 'Point') return
        const globo = new maplibregl.Popup({ offset: 12 }).setLngLat(f.geometry.coordinates as [number, number])
          .setDOMContent(ficha(f.properties as Record<string, string>, f.geometry.coordinates))
        unico(globo)
        globo.addTo(m)
      })
      m.on('mouseenter', 'servicios', () => { m.getCanvas().style.cursor = 'pointer' })
      m.on('mouseleave', 'servicios', () => { m.getCanvas().style.cursor = '' })
      setListo(true)
      // En celular los créditos quedan plegados detrás del botón ⓘ
      const creditos = movil ? div.current?.querySelector('.maplibregl-ctrl-attrib') : null
      creditos?.classList.remove('maplibregl-compact-show')
      creditos?.removeAttribute('open')
    })
    m.on('click', (e) => {
      // Tocar un servicio abre su ficha sin cambiar el lugar consultado
      if (m.getLayer('servicios') && m.queryRenderedFeatures(e.point, { layers: ['servicios'] }).length) return
      marca.current?.remove()
      marca.current = new maplibregl.Marker({ color: '#0b1d33' }).setLngLat(e.lngLat).addTo(m)
      click.current([e.lngLat.lng, e.lngLat.lat])
      // Tocar cerca de un barrio señalado (300 m, o 45 px con el mapa alejado) abre su globo
      const cercano = avisados.current
        .map((a) => ({ ...a, km: distanciaKm(a.punto, [e.lngLat.lng, e.lngLat.lat]), px: m.project(a.punto).dist(e.point) }))
        .filter((a) => a.km <= 0.3 || a.px <= 45)
        .sort((a, b) => a.km - b.km)[0]
      if (cercano && !cercano.marcador.getPopup().isOpen()) cercano.marcador.togglePopup()
    })
    return () => { tamano.disconnect(); m.remove(); setListo(false) }
  }, [])

  useEffect(() => { mapa.current?.flyTo({ center: CENTRO[ciudad], zoom: ciudad === 'Clorinda' ? 13 : innerWidth < 900 ? 11.4 : 12 }) }, [ciudad])
  useEffect(() => {
    if (!foco) return
    const m = mapa.current!
    marca.current?.remove()
    marca.current = new maplibregl.Marker({ color: '#0b1d33' }).setLngLat(foco).addTo(m)
    m.flyTo({ center: foco, zoom: 15 })
  }, [foco])

  // Capas de Sentinel-1: se crean al conocer la fecha de la última pasada y se renuevan si cambia
  useEffect(() => {
    const m = mapa.current
    if (!m || !listo || !fechaAgua) return
    for (const [id, capa] of [['agua', 'observed_water_extent'], ['inundacion', 'observed_flood_extent']] as const) {
      const fuente = m.getSource(id) as maplibregl.RasterTileSource | undefined
      if (fuente) fuente.setTiles([teselas(capa, fechaAgua)])
      else {
        m.addSource(id, { type: 'raster', tileSize: 512, maxzoom: 16, tiles: [teselas(capa, fechaAgua)], attribution: GFM_CREDITO })
        m.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.75 } }, 'simulacion')
      }
    }
  }, [listo, fechaAgua])

  useEffect(() => {
    const m = mapa.current
    if (!m || !listo) return
    for (const [grupo, ids] of Object.entries(GRUPOS))
      for (const id of ids) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', capas[grupo as keyof Capas] ? 'visible' : 'none')
    const porClase = (bajo: number, parcial: (f: (typeof FRANJAS)[number]) => number) => ['match', ['get', 'clase'],
      ...FRANJAS.flatMap((f) => [f.clase, { bajo, parcial: parcial(f), sobre: 0 }[exposicion(f.clase, altura)]]), 0] as unknown as ExpressionSpecification
    // La franja en curso se oscurece a medida que la altura avanza dentro de su rango
    const avance = (f: (typeof FRANJAS)[number]) => {
      const min = Math.max(f.min, 8.7), max = Math.min(f.max, 13)
      return 0.15 + 0.4 * Math.min(1, Math.max(0, (altura - min) / (max - min)))
    }
    m.setPaintProperty('simulacion', 'fill-opacity', porClase(0.65, avance))
    m.setPaintProperty('simulacion', 'fill-opacity-transition', { duration: 0 })
    m.setPaintProperty('simulacion-borde', 'line-opacity', porClase(1, () => 0.6))
    m.setPaintProperty('original', 'raster-opacity', opacidad)
  }, [listo, capas, altura, opacidad, fechaAgua])

  // Mapa gráfico o satelital: en satelital se ocultan las líneas de calles (quedan los nombres) y se aclaran las cotas
  useEffect(() => {
    const m = mapa.current
    if (!m || !listo) return
    m.setLayoutProperty('satelite', 'visibility', satelite ? 'visible' : 'none')
    for (const id of callesBase.current) m.setLayoutProperty(id, 'visibility', satelite ? 'none' : 'visible')
    m.setPaintProperty('franjas', 'fill-opacity', satelite ? 0.42 : 0.72)
    m.setPaintProperty('franjas-borde', 'line-width', satelite ? 1.8 : 1)
    if (m.getLayer('agua')) m.setPaintProperty('agua', 'raster-opacity', satelite ? 0.55 : 0.75)
  }, [listo, satelite, fechaAgua])

  // Reportes verificados y centros de evacuados (marcadores con ficha; los textos no se interpretan como HTML)
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const marcador = (lon: number, lat: number, clase: string, icono: string, lineas: string[]) => {
      const el = document.createElement('button')
      el.className = `marcador ${clase}`
      el.setAttribute('aria-label', lineas[0])
      el.appendChild(document.createElement('i')).className = `bi bi-${icono}`
      const ficha = document.createElement('div')
      ficha.className = 'ficha'
      lineas.forEach((t, i) => { ficha.appendChild(document.createElement(i ? 'span' : 'strong')).textContent = t })
      const marca = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).setPopup(new maplibregl.Popup({ offset: 16 }).setDOMContent(ficha)).addTo(m)
      unico(marca.getPopup())
      // El toque no llega al mapa (no cambia el lugar consultado), así que el globo se abre acá.
      // Con teclado (detail 0) ya lo abre MapLibre.
      el.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail) marca.togglePopup() })
      return marca
    }
    const barrios = vigilados.map((v) => ({ punto: v.punto, marcador: marcador(v.punto[0], v.punto[1], v.nivel,
      v.nivel === 'alerta' ? 'exclamation-triangle-fill' : 'exclamation',
      [v.nombre, 'Posible barrio inundable (estimación)', ...v.motivos, 'No está confirmado. Ante dudas, llamá al 103.']) }))
    avisados.current = barrios
    const todos = [
      ...reportes.map((r) => marcador(r.lon, r.lat, 'reporte', r.categoria === 'calle_cortada' ? 'sign-stop-fill' : 'exclamation-lg',
        [CATEGORIAS[r.categoria] ?? 'Reporte', `Verificado · ${fmtFecha(r.creado)}`, ...(r.nota ? [r.nota] : [])])),
      ...centros.filter((c) => c.lat != null && c.lon != null).map((c) => marcador(c.lon!, c.lat!, 'centro', 'house-heart-fill',
        [c.nombre, `Centro de evacuados · ${ESTADOS_CENTRO[c.estado]}`, ...(c.telefono ? [c.telefono] : [])])),
      ...barrios.map((b) => b.marcador),
    ]
    return () => todos.forEach((x) => x.remove())
  }, [JSON.stringify(reportes), JSON.stringify(centros), JSON.stringify(vigilados)])

  // Fuerza la lectura de las fuentes si el navegador volvió a tener conexión
  useEffect(() => {
    const f = () => (mapa.current?.getSource('servicios') as GeoJSONSource | undefined)?.setData('./data/servicios.geojson')
    addEventListener('online', f)
    return () => removeEventListener('online', f)
  }, [])

  return <div ref={div} className="mapa" aria-label="Mapa interactivo" />
}
