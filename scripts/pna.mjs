// Interpreta la tabla pública de alturas de Prefectura Naval Argentina
const MESES = { ENE: 1, JAN: 1, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DIC: 12, DEC: 12 }

export function parsePrefectura(html, puerto) {
  const fila = html.split(/<tr[\s>]/i).find((t) => new RegExp(`data-label="Puerto:">\\s*${puerto}\\s*<`, 'i').test(t))
  if (!fila) return null
  const celda = (etiqueta) =>
    fila.match(new RegExp(`data-label="${etiqueta}"[^>]*>([\\s\\S]*?)</td>`, 'i'))?.[1].replace(/<[^>]+>/g, '').trim()
  const altura = Number(celda('Ultimo Registro:'))
  const f = celda('Fecha Hora:')?.match(/(\d{2})\/([A-Z]{3})\/(\d{2}) - (\d{2})(\d{2})/i)
  if (!Number.isFinite(altura) || !f || !MESES[f[2].toUpperCase()]) return null
  const mes = String(MESES[f[2].toUpperCase()]).padStart(2, '0')
  return { altura, fecha: `20${f[3]}-${mes}-${f[1]}T${f[4]}:${f[5]}:00-03:00`, estado: celda('Estado:') ?? '' }
}
