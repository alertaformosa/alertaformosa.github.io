// Descarga el último registro de PNA. Si falla, conserva el archivo anterior.
import { writeFileSync } from 'node:fs'
import { parsePrefectura } from './pna.mjs'

const URL_PNA = 'https://contenidosweb.prefecturanaval.gob.ar/alturas/'
try {
  const r = await fetch(URL_PNA, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const html = await r.text()
  const data = { consultado: new Date().toISOString(), fuente: URL_PNA, formosa: parsePrefectura(html, 'FORMOSA'), clorinda: parsePrefectura(html, 'PILCOMAYO') }
  if (!data.formosa && !data.clorinda) throw new Error('la tabla cambió de formato')
  writeFileSync('public/data/prefectura.json', JSON.stringify(data, null, 1))
  console.log(data)
} catch (e) {
  console.warn('No se pudo actualizar PNA:', e.message)
}
