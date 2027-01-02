// Devuelve el último registro de Prefectura. Público y de solo lectura.
// La respuesta se guarda 15 minutos en memoria para no sobrecargar el sitio de PNA.
import { parsePrefectura } from '../../../scripts/pna.mjs'
import { pedirConCertificadoFijado } from './tls-fijado.ts'

const HOST_PNA = 'contenidosweb.prefecturanaval.gob.ar'
const URL_PNA = `https://${HOST_PNA}/alturas/`
// SHA-256 del certificado de PNA que venció el 01/01/2027 (*.prefecturanaval.gob.ar, emitido por Sectigo).
// Solo se acepta ese. Cuando PNA lo renueve, la lectura normal vuelve a funcionar y esto no se usa.
const HUELLA_VENCIDA = 'f456c2e10ee259f5fdf7abc75aa6ca8d488e5ac4e10b128de179a94410d8647b'
const CABECERAS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Content-Type': 'application/json; charset=utf-8',
}
let cache: { t: number; cuerpo: string } | null = null

async function leerPNA(): Promise<string> {
  try {
    const r = await fetch(URL_PNA, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'FormosaAlerta' } })
    if (!r.ok) throw new Error(`PNA respondió ${r.status}`)
    return await r.text()
  } catch (e) {
    if (!String(e).includes('certificate expired')) throw e
    const con = await Deno.connect({ hostname: HOST_PNA, port: 443 })
    let cerrada = false
    const cerrar = () => { if (!cerrada) { cerrada = true; con.close() } }
    const limite = setTimeout(cerrar, 20_000)
    try {
      const r = await pedirConCertificadoFijado(con, HOST_PNA, '/alturas/', HUELLA_VENCIDA)
      if (r.estado !== 200) throw new Error(`PNA respondió ${r.estado}`)
      return r.cuerpo
    } finally {
      clearTimeout(limite)
      cerrar()
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CABECERAS })
  if (cache && Date.now() - cache.t < 15 * 60_000) return new Response(cache.cuerpo, { headers: CABECERAS })
  try {
    const html = await leerPNA()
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
