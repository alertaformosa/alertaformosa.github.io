// Devuelve el último registro de Prefectura. Público y de solo lectura.
// La respuesta se guarda 15 minutos en memoria para no sobrecargar el sitio de PNA.
import { parsePrefectura } from '../../../scripts/pna.mjs'

const URL_PNA = 'https://contenidosweb.prefecturanaval.gob.ar/alturas/'
const CABECERAS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Content-Type': 'application/json; charset=utf-8',
}
let cache: { t: number; cuerpo: string } | null = null

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CABECERAS })
  if (cache && Date.now() - cache.t < 15 * 60_000) return new Response(cache.cuerpo, { headers: CABECERAS })
  try {
    const r = await fetch(URL_PNA, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'FormosaAlerta' } })
    if (!r.ok) throw new Error(`PNA respondió ${r.status}`)
    const html = await r.text()
    const datos = {
      consultado: new Date().toISOString(),
      fuente: URL_PNA,
      region: Deno.env.get('SB_REGION'),
      formosa: parsePrefectura(html, 'FORMOSA'),
      clorinda: parsePrefectura(html, 'PILCOMAYO'),
    }
    if (!datos.formosa && !datos.clorinda) throw new Error('la tabla de PNA cambió de formato')
    cache = { t: Date.now(), cuerpo: JSON.stringify(datos) }
    return new Response(cache.cuerpo, { headers: CABECERAS })
  } catch (e) {
    // Ante una falla se entrega la última copia (con su fecha) o un error explícito
    if (cache) return new Response(cache.cuerpo, { headers: CABECERAS })
    return new Response(JSON.stringify({ error: String(e) }), { status: 502, headers: CABECERAS })
  }
})
