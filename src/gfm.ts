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
