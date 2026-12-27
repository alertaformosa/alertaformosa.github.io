// Agua detectada por Sentinel-1: Copernicus EMS, Global Flood Monitoring (WMS público).
import type { Ciudad } from './data'
import { CENTRO } from './data'

const WMS = 'https://geoserver.gfm.eodc.eu/geoserver/gfm/wms?service=WMS&version=1.3.0&request=GetMap&styles=&crs=EPSG:3857&format=image/png&transparent=true'
export const GFM_CREDITO = 'Agua: Copernicus EMS (GFM), Sentinel-1'

export const teselas = (capa: 'observed_water_extent' | 'observed_flood_extent', fecha: string) =>
  `${WMS}&layers=${capa}_group_layer&time=${fecha}&width=512&height=512&bbox={bbox-epsg-3857}`

const mercator = (lon: number, lat: number) =>
  [(lon * 20037508.34) / 180, Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 6378137]

async function hayDatos(ciudad: Ciudad, fecha: string): Promise<boolean> {
  const [lon, lat] = CENTRO[ciudad]
  const bbox = [...mercator(lon - 0.1, lat - 0.08), ...mercator(lon + 0.1, lat + 0.08)].join(',')
  const r = await fetch(`${WMS}&layers=observed_water_extent_group_layer&time=${fecha}&width=64&height=64&bbox=${bbox}`,
    { signal: AbortSignal.timeout(30_000) })
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw new Error('GFM no respondió')
  const img = await createImageBitmap(await r.blob())
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 64
  const ctx = lienzo.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const px = ctx.getImageData(0, 0, 64, 64).data
  let pintados = 0
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) pintados++
  return pintados > 20 // el río siempre tiene agua: una imagen vacía significa que no hubo pasada
}

/** Fecha (UTC) de la pasada procesada más reciente sobre la localidad, buscando hasta 20 días atrás. */
export async function ultimaPasada(ciudad: Ciudad): Promise<string> {
  for (let d = 0; d <= 20; d++) {
    const fecha = new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10)
    if (await hayDatos(ciudad, fecha)) return fecha
  }
  throw new Error('sin pasadas recientes')
}

/** De los puntos dados, cuáles tienen agua fuera de lo habitual en al menos el 5 % de un radio de 300 m. */
export async function conAguaCerca(fecha: string, puntos: { id: string; punto: [number, number] }[]): Promise<string[]> {
  const px = puntos.map((p) => mercator(...p.punto))
  const margen = 500
  const x0 = Math.min(...px.map((p) => p[0])) - margen, x1 = Math.max(...px.map((p) => p[0])) + margen
  const y0 = Math.min(...px.map((p) => p[1])) - margen, y1 = Math.max(...px.map((p) => p[1])) + margen
  const escala = Math.max(x1 - x0, y1 - y0) / 1600
  const w = Math.round((x1 - x0) / escala), h = Math.round((y1 - y0) / escala)
  const r = await fetch(`${WMS}&layers=observed_flood_extent_group_layer&time=${fecha}&width=${w}&height=${h}&bbox=${x0},${y0},${x1},${y1}`,
    { signal: AbortSignal.timeout(40_000) })
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw new Error('GFM no respondió')
  const lienzo = document.createElement('canvas')
  lienzo.width = w; lienzo.height = h
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(await createImageBitmap(await r.blob()), 0, 0)
  const datos = ctx.getImageData(0, 0, w, h).data
  return puntos.filter((p, i) => {
    const cx = Math.round((px[i][0] - x0) / escala), cy = Math.round((y1 - px[i][1]) / escala)
    // Mercator estira las distancias por 1/cos(latitud)
    const radio = Math.round(300 / Math.cos((p.punto[1] * Math.PI) / 180) / escala)
    let total = 0, agua = 0
    for (let dy = -radio; dy <= radio; dy++) for (let dx = -radio; dx <= radio; dx++) {
      const x = cx + dx, y = cy + dy
      if (dx * dx + dy * dy > radio * radio || x < 0 || y < 0 || x >= w || y >= h) continue
      total++
      if (datos[(y * w + x) * 4 + 3] > 0) agua++
    }
    return total > 0 && agua / total >= 0.05
  }).map((p) => p.id)
}
