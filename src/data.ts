import { useEffect, useState } from 'react'

export type Ciudad = 'Formosa' | 'Clorinda'
export const CENTRO: Record<Ciudad, [number, number]> = { Formosa: [-58.185, -26.175], Clorinda: [-57.718, -25.285] }

const INA = 'https://alerta.ina.gob.ar/a5'
// Lector de Prefectura en Supabase. Debe ejecutarse en São Paulo: desde otras regiones PNA no responde.
const PNA = 'https://kwsfdfpicqciqcrzslms.supabase.co/functions/v1/alturas?forceFunctionRegion=sa-east-1'

const ESTACION: Record<Ciudad, number> = { Formosa: 57, Clorinda: 55 } // Puerto Formosa / Puerto Pilcomayo

export type Punto = { t: string; v: number }
export type Prono = { t: string; v: number; lo: number; hi: number }
export type Rio = {
  obs: Punto[]
  prono: Prono[]
  emitido?: string
  ultimo?: Punto & { fuente: string }
}

export type Cargado<T> = { data?: T; consultado?: number; error?: boolean }

/** Consulta periódica. Ante una falla conserva el último dato válido y su fecha de consulta. */
export function usePeriodico<T>(clave: string, cargar: () => Promise<T>, minutos = 15): Cargado<T> {
  const [estado, setEstado] = useState<Cargado<T>>({})
  useEffect(() => {
    let vivo = true
    let guardado: Cargado<T> = {}
    try { guardado = JSON.parse(localStorage.getItem(clave) ?? '{}') } catch { /* copia dañada */ }
    setEstado(guardado)
    let ultimoPedido = 0
    const pedir = () => {
      ultimoPedido = Date.now()
      return cargar()
        .then((data) => {
          const nuevo = { data, consultado: Date.now() }
          try { localStorage.setItem(clave, JSON.stringify(nuevo)) } catch { /* sin espacio */ }
          guardado = nuevo
          if (vivo) setEstado(nuevo)
        })
        .catch(() => vivo && setEstado({ ...guardado, error: true }))
    }
    pedir()
    const id = setInterval(pedir, minutos * 60_000)
    // El celular pausa el temporizador en segundo plano: al volver a la app se consulta de nuevo
    const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultimoPedido > 60_000) pedir() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { vivo = false; clearInterval(id); document.removeEventListener('visibilitychange', alVolver) }
  }, [clave])
  return estado
}

export async function json<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`${r.status}`)
  return r.json()
}

export async function cargarRio(ciudad: Ciudad): Promise<Rio> {
  const id = ESTACION[ciudad]
  const dia = (d: number) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10)
  type Obs = { timestart: string; valor: number }
  type Corrida = { forecast_date: string; series: { pronosticos: { timestart: string; valor: number; qualifier: string }[] }[] }
  const [obs, corrida, pna] = await Promise.all([
    json<Obs[]>(`${INA}/obs/puntual/series/${id}/observaciones?timestart=${dia(-30)}&timeend=${dia(2)}`),
    json<Corrida>(`${INA}/sim/calibrados/312/corridas/last?estacion_id=${id}&var_id=2&includeProno=true`).catch(() => null),
    json<Record<string, { altura: number; fecha: string } | null>>(PNA)
      // Si la función falla, queda la copia publicada con el sitio (con su fecha)
      .catch(() => json<Record<string, { altura: number; fecha: string } | null>>('./data/prefectura.json'))
      .catch(() => null),
  ])
  const puntos = obs.map((o) => ({ t: o.timestart, v: o.valor })).sort((a, b) => a.t.localeCompare(b.t))

  const porFecha = new Map<string, Record<string, number>>()
  for (const p of corrida?.series[0]?.pronosticos ?? []) {
    porFecha.set(p.timestart, { ...porFecha.get(p.timestart), [p.qualifier]: p.valor })
  }
  const prono = [...porFecha]
    .filter(([, q]) => q.main != null)
    .map(([t, q]) => ({ t, v: q.main, lo: q.inferior ?? q.lower ?? q.main, hi: q.superior ?? q.upper ?? q.main }))
    .sort((a, b) => a.t.localeCompare(b.t))

  const candidatos = puntos.length ? [{ ...puntos[puntos.length - 1], fuente: 'INA (registro PNA)' }] : []
  const p = pna?.[ciudad.toLowerCase()]
  if (p) candidatos.push({ t: p.fecha, v: p.altura, fuente: 'Prefectura Naval Argentina' })
  candidatos.sort((a, b) => Date.parse(b.t) - Date.parse(a.t))
  return { obs: puntos, prono, emitido: corrida?.forecast_date, ultimo: candidatos[0] }
}

export type Clima = {
  current: { time: string; temperature_2m: number; apparent_temperature: number; relative_humidity_2m: number; precipitation: number; wind_speed_10m: number; wind_direction_10m: number }
  hourly: { time: string[]; precipitation: number[]; precipitation_probability: number[] }
  daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_sum: number[]; precipitation_probability_max: number[] }
}

export function cargarClima(ciudad: Ciudad) {
  const [lon, lat] = CENTRO[ciudad]
  return json<Clima>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=America%2FArgentina%2FCordoba&forecast_days=7` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m' +
    '&hourly=precipitation,precipitation_probability' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max')
}

const TZ = 'America/Argentina/Cordoba'
export const fmtFecha = (t: string | number) =>
  new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(new Date(t))
export const fmtDia = (t: string) =>
  new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', timeZone: TZ }).format(new Date(t.length === 10 ? `${t}T12:00:00-03:00` : t))
export const num = (v: number, d = 2) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d })
