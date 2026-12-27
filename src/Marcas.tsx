// Marcas de referencia del río, con la distancia a la altura actual.
// Picos: serie diaria del INA (57 Puerto Formosa, 55 Puerto Pilcomayo), consultada el 27/12/2026.
import { num, type Ciudad } from './data'
import { COTA_ALERTA, COTA_EVAC, RECORD_1983_FORMOSA } from './sim'

export type Marca = { v: number; nombre: string; color: string; fuente: string }

export const MARCAS: Record<Ciudad, Marca[]> = {
  Formosa: [
    { v: 11.7, nombre: 'Coronamiento de la defensa', color: '#5b3a1a', fuente: 'Gobierno de Formosa' },
    { v: RECORD_1983_FORMOSA, nombre: 'Récord 1983', color: '#8b3fc4', fuente: 'GEOFOR' },
    { v: 9.81, nombre: 'Pico 2016 (5/1)', color: '#2b78b8', fuente: 'INA' },
    { v: COTA_EVAC.Formosa, nombre: 'Evacuación', color: '#c8333a', fuente: 'PNA' },
    { v: COTA_ALERTA.Formosa, nombre: 'Alerta', color: '#d98a00', fuente: 'PNA' },
  ],
  Clorinda: [
    { v: 9.22, nombre: 'Pico 1983 (30/5)', color: '#8b3fc4', fuente: 'INA' },
    { v: 8.3, nombre: 'Pico 2016 (1/1)', color: '#2b78b8', fuente: 'INA' },
    { v: COTA_EVAC.Clorinda, nombre: 'Evacuación', color: '#c8333a', fuente: 'PNA' },
    { v: COTA_ALERTA.Clorinda, nombre: 'Alerta', color: '#d98a00', fuente: 'PNA' },
  ],
}

export default function Marcas({ ciudad, actual }: { ciudad: Ciudad; actual: number }) {
  const filas = [...MARCAS[ciudad], { v: actual, nombre: 'Ahora', color: '', fuente: '' }]
    .sort((a, b) => b.v - a.v)
  return <section className="marcas" aria-label={`Marcas del río en ${ciudad}`}>
    <h3>Marcas del río en {ciudad}</h3>
    <ol>{filas.map((m) => {
      if (m.nombre === 'Ahora') return <li key="ahora" className="ahora"><b>{num(actual)} m</b><span>Ahora</span></li>
      const cm = Math.round((actual - m.v) * 100)
      return <li key={m.nombre} style={{ borderColor: m.color }}>
        <b>{num(m.v)} m</b><span>{m.nombre}</span>
        <small>{cm === 0 ? 'en esa marca' : cm > 0 ? `superada por ${cm} cm` : `faltan ${-cm} cm`}</small>
      </li>
    })}</ol>
    <p className="nota">Fuentes: {ciudad === 'Formosa' ? 'Prefectura (alerta y evacuación), INA (2016), GEOFOR (1983) y Gobierno de Formosa (defensa)' : 'Prefectura (alerta y evacuación) e INA (picos históricos)'}.</p>
  </section>
}
