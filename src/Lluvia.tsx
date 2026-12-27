// Resumen de lluvias a 5 días para la pantalla de inicio (modelo Open-Meteo).
import { fmtDia, fmtFecha, num, type Ciudad, type Clima } from './data'
import { Icono } from './paneles'

const icono = (mm: number) => mm >= 20 ? 'cloud-rain-heavy' : mm >= 1 ? 'cloud-drizzle' : 'cloud-sun'
const nombreDia = (d: string) =>
  new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace('.', '')

export default function Lluvia({ ciudad, clima, consultado, verMas }: { ciudad: Ciudad; clima: Clima; consultado: number; verMas: () => void }) {
  // en-CA da AAAA-MM-DD; una copia guardada puede traer días que ya pasaron
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Cordoba' }).format(new Date())
  const d = clima.daily
  const dias = d.time.map((fecha, i) => ({ fecha, mm: d.precipitation_sum[i], prob: d.precipitation_probability_max[i],
    max: d.temperature_2m_max[i], min: d.temperature_2m_min[i] })).filter((x) => x.fecha >= hoy).slice(0, 5)
  if (!dias.length) return null
  const total = dias.reduce((a, x) => a + x.mm, 0)

  return <section className="lluvia" aria-label={`Pronóstico de lluvia en ${ciudad}`}>
    <h3><Icono n="cloud-rain" /> Lluvia en {ciudad}: {num(total, 0)} mm en {dias.length} días</h3>
    <ol>{dias.map((x) => <li key={x.fecha} className={x.mm >= 20 ? 'fuerte' : ''}>
      <b>{x.fecha === hoy ? 'Hoy' : nombreDia(x.fecha)}</b><small>{fmtDia(x.fecha)}</small>
      <Icono n={icono(x.mm)} />
      <strong>{num(x.mm, 0)} mm</strong><small>{x.prob}% prob.</small>
      <small>{Math.round(x.min)}° / {Math.round(x.max)}°</small>
    </li>)}</ol>
    <p className="nota">Estimación del modelo Open-Meteo ({fmtFecha(consultado)}), no es el pronóstico oficial. <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noreferrer">Alertas del SMN</a></p>
    <button className="ancho" onClick={verMas}>Ver el tiempo completo</button>
  </section>
}
