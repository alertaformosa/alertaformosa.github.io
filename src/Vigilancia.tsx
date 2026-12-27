// Barrios a vigilar por posible ingreso de agua. Es una estimación, no una observación en el lugar.
import { fmtDia } from './data'
import { Icono } from './paneles'
import type { Vigilado } from './sim'

export default function Vigilancia({ barrios, fechaAgua, ir }: { barrios: Vigilado[]; fechaAgua: string | undefined; ir: (p: [number, number]) => void }) {
  const altos = barrios.filter((b) => b.nivel === 'alerta').length
  const fila = (b: Vigilado) => <li key={b.id} className={b.nivel}>
    <button className="enlace" onClick={() => ir(b.punto)}><Icono n={b.nivel === 'alerta' ? 'exclamation-triangle-fill' : 'exclamation-circle'} /> {b.nombre}</button>
    <small>{b.motivos.join(' · ')}</small>
  </li>
  return <section className="vigilancia" aria-label="Barrios con posible ingreso de agua">
    <h3><Icono n="exclamation-triangle-fill" /> Posible ingreso de agua: {barrios.length} barrios</h3>
    {barrios.length === 0 && <p>Con los datos actuales ningún barrio cumple el criterio. No significa que no haya agua.</p>}
    <ul>{barrios.slice(0, 5).map(fila)}</ul>
    {barrios.length > 5 && <details><summary>Ver los {barrios.length} barrios ({altos} en alerta)</summary><ul>{barrios.slice(5).map(fila)}</ul></details>}
    <p className="nota"><b>Estimación, no confirmada.</b> Cruza cercanía al río o riacho (OpenStreetMap), cota del terreno (GEOFOR), altura actual{fechaAgua ? ` y satélite del ${fmtDia(fechaAgua + 'T12:00:00Z')}` : ''}. No considera defensas ni bombeo, y los riachos no tienen medición. No es una orden de evacuación: ante dudas, llamá al <a href="tel:103">103</a>.</p>
  </section>
}
