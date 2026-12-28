// Acumula las lecturas de Prefectura para calcular la variación en 24 h y renueva la copia de respaldo.
// Corre en GitHub Actions antes de compilar: une la copia del repositorio, la ya publicada y la lectura actual.
import { readFile, writeFile } from 'node:fs/promises'

const ARCHIVO = 'public/data/historial.json'
const PUBLICADO = 'https://alertaformosa.com.ar/data/historial.json'
const FUNCION = 'https://kwsfdfpicqciqcrzslms.supabase.co/functions/v1/alturas?forceFunctionRegion=sa-east-1'

const pedir = (url) => fetch(url, { signal: AbortSignal.timeout(40_000), cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url}: ${r.status}`))))
  .catch((e) => { console.warn(String(e)); return null })

const [local, publicado, actual] = await Promise.all([
  readFile(ARCHIVO, 'utf8').then(JSON.parse), pedir(`${PUBLICADO}?t=${Date.now()}`), pedir(FUNCION),
])
const desde = Date.now() - 10 * 86400_000
const salida = {}
for (const ciudad of ['formosa', 'clorinda']) {
  const porFecha = new Map([...(local[ciudad] ?? []), ...(publicado?.[ciudad] ?? [])])
  const a = actual?.[ciudad]
  if (a) porFecha.set(a.fecha, a.altura)
  salida[ciudad] = [...porFecha].filter(([f]) => Date.parse(f) >= desde).sort((x, y) => Date.parse(x[0]) - Date.parse(y[0]))
}
await writeFile(ARCHIVO, JSON.stringify(salida))
// Renueva la copia de respaldo que usa la app si la función no responde
if (actual?.formosa && actual?.clorinda) await writeFile('public/data/prefectura.json', JSON.stringify(actual, null, 1))
console.log(Object.entries(salida).map(([c, l]) => `${c}: ${l.length} lecturas`).join(', '))
