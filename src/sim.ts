// Análisis territorial rápido (Nivel 1) sobre las franjas de cota del mapa de GEOFOR.
// Compara cotas; NO calcula conectividad hidráulica, profundidad ni tiempos.

export const COTA_EVAC = { Formosa: 8.3, Clorinda: 6.0 }
export const COTA_ALERTA = { Formosa: 7.8, Clorinda: 5.35 }
export const RECORD_1983_FORMOSA = 10.73

export const FRANJAS = [
  { clase: 1, min: -Infinity, max: 9.69, color: '#d15e6d', rango: 'Menos de 9,69 m', texto: 'Alto riesgo de inundación' },
  { clase: 2, min: 9.69, max: 10.73, color: '#f4ad8e', rango: '9,69 a 10,73 m', texto: 'Apta mientras la defensa contenga' },
  { clase: 3, min: 10.73, max: 11.7, color: '#fbe39a', rango: '10,73 a 11,70 m', texto: 'Apta si el río no supera el récord de 1983' },
  { clase: 4, min: 11.7, max: 12.2, color: '#c0e298', rango: '11,70 a 12,20 m', texto: 'Medianamente apta' },
  { clase: 5, min: 12.2, max: Infinity, color: '#5bb47e', rango: 'Más de 12,20 m', texto: 'Mejores aptitudes' },
]

export type Exposicion = 'bajo' | 'parcial' | 'sobre'

/** Situación de una franja respecto de una altura de río en el hidrómetro de Puerto Formosa. */
export function exposicion(clase: number, altura: number): Exposicion {
  const f = FRANJAS[clase - 1]
  if (f.max <= altura) return 'bajo'
  return f.min < altura ? 'parcial' : 'sobre'
}

/** Suma, para un vector de valores por franja, lo que queda por debajo y lo parcialmente por debajo. */
export function resumen(porFranja: number[], altura: number) {
  let bajo = 0, parcial = 0
  porFranja.forEach((v, i) => {
    const e = exposicion(i + 1, altura)
    if (e === 'bajo') bajo += v
    else if (e === 'parcial') parcial += v
  })
  return { bajo, parcial }
}

type Ring = number[][]

/** Área en km² (proyección local; suficiente a escala urbana). */
export function areaKm2(polys: Ring[][]): number {
  let total = 0
  for (const rings of polys) {
    rings.forEach((r, i) => {
      let a = 0
      for (let j = 0; j < r.length - 1; j++) a += r[j][0] * r[j + 1][1] - r[j + 1][0] * r[j][1]
      const k = 111.32 * 110.85 * Math.cos((r[0][1] * Math.PI) / 180)
      total += (i === 0 ? 1 : -1) * Math.abs(a / 2) * k
    })
  }
  return total
}

export function dentro(p: [number, number], polys: Ring[][]): boolean {
  const enAnillo = (r: Ring) => {
    let c = false
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j]
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
    }
    return c
  }
  return polys.some((rings) => enAnillo(rings[0]) && !rings.slice(1).some(enAnillo))
}

export function distanciaKm(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** Variación contra la lectura más cercana a 24 h antes (±3 h). Devuelve también las horas reales que separan ambas. */
export function variacion24(historial: [string, number][], ultimo: { t: string; v: number }) {
  const objetivo = Date.parse(ultimo.t) - 24 * 3600_000
  let mejor: [string, number] | undefined
  for (const h of historial) {
    const d = Math.abs(Date.parse(h[0]) - objetivo)
    if (d <= 3 * 3600_000 && (!mejor || d < Math.abs(Date.parse(mejor[0]) - objetivo))) mejor = h
  }
  return mejor ? { cm: Math.round((ultimo.v - mejor[1]) * 100), horas: Math.round((Date.parse(ultimo.t) - Date.parse(mejor[0])) / 3600_000), antes: mejor } : null
}

/** Estacionado: la lectura de al menos 6 h antes (hasta 12 h) y todas las posteriores marcan lo mismo que la última. */
export function estacionado(historial: [string, number][], ultimo: { t: string; v: number }) {
  const fin = Date.parse(ultimo.t)
  const previas = historial.map(([t, v]) => ({ edad: (fin - Date.parse(t)) / 3600_000, v })).filter((p) => p.edad > 0)
  const desde = Math.min(...previas.map((p) => p.edad).filter((e) => e >= 6))
  return desde <= 12 && previas.every((p) => p.edad > desde || p.v === ultimo.v)
}

export type Vigilado = { id: string; nombre: string; punto: [number, number]; nivel: 'alerta' | 'atencion'; motivos: string[] }
export type BarrioDatos = { nombre: string; osm: string; franjas?: number[]; distAgua?: number; curso?: string }

/** Alerta: cerca del agua y con al menos 20 % del terreno bajo la altura actual (o agua vista por satélite).
 *  Atención: cerca del agua con terreno en la franja del río, o agua vista por satélite lejos de un curso. */
export function vigilar(barrios: { punto: [number, number]; p: BarrioDatos }[], altura: number | undefined, satelite: string[]): Vigilado[] {
  const orden = { alerta: 0, atencion: 1 }
  return barrios.flatMap(({ punto, p }) => {
    const cerca = p.distAgua != null && p.distAgua <= 500
    const t = p.franjas && altura != null ? resumen(p.franjas, altura) : null
    const visto = satelite.includes(p.osm)
    const nivel = cerca && ((t && t.bajo >= 20) || visto) ? 'alerta' : (cerca && t && t.bajo + t.parcial >= 20) || visto ? 'atencion' : null
    if (!nivel) return []
    const motivos = [
      ...(cerca ? [`a ${p.distAgua} m de ${p.curso || 'un curso de agua'}`] : []),
      ...(t && t.bajo >= 20 ? [`${t.bajo}% del terreno bajo el río`] : t && t.bajo + t.parcial >= 20 ? ['terreno casi a la altura del río'] : []),
      ...(visto ? ['el satélite vio agua fuera de lo habitual'] : []),
    ]
    return [{ id: p.osm, nombre: p.nombre, punto, nivel, motivos, bajo: t?.bajo ?? 0 } as Vigilado & { bajo: number }]
  }).sort((a, b) => orden[a.nivel] - orden[b.nivel] || (b as { bajo: number } & Vigilado).bajo - (a as { bajo: number } & Vigilado).bajo)
}
