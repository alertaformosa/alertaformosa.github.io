import { useState } from 'react'
import { fmtDia, type Ciudad } from './data'
import { SERVICIOS } from './estilos'
import type { Capas } from './MapView'
import { FRANJAS } from './sim'

export default function Referencias({ ciudad, capas, reportes, centros, fechaAgua }: { fechaAgua: string | undefined; ciudad: Ciudad; capas: Capas; reportes: boolean; centros: boolean }) {
  const [abierto, setAbierto] = useState(innerWidth >= 900)
  const formosa = ciudad === 'Formosa'
  if (!abierto) return <button className="ref-boton" onClick={() => setAbierto(true)}><i className="bi bi-list-ul" aria-hidden="true" /> Referencias</button>
  return (
    <section className="referencias" aria-label="Referencias del mapa">
      <header><b>Referencias</b><button onClick={() => setAbierto(false)} aria-label="Cerrar referencias">✕</button></header>

      {formosa && capas.franjas && <>
        <h4>Cota del terreno</h4>
        {[...FRANJAS].reverse().map((f) => <div key={f.clase} className="ref"><i style={{ background: f.color }} /><span><b>{f.rango}</b><small>{f.texto}</small></span></div>)}
      </>}
      {!formosa && <p><small>Clorinda todavía no tiene relevamiento de cotas en este mapa.</small></p>}

      {formosa && capas.simulacion && <>
        <h4>Simulación (hipotética)</h4>
        <div className="ref"><i style={{ background: '#1746c9', opacity: 0.85 }} /><span>Toda la franja bajo la altura elegida</span></div>
        <div className="ref"><i style={{ background: '#8f97c9' }} /><span>Solo una parte (más oscuro cuanto más sube)</span></div>
      </>}

      <h4>En el mapa</h4>
      {(capas.agua || capas.inundacion) && <>
        {capas.agua && <div className="ref"><i style={{ background: '#0c84a8' }} /><span>Agua vista por satélite{fechaAgua ? ` el ${fmtDia(fechaAgua + 'T12:00:00Z')}` : ': buscando…'}</span></div>}
        {capas.inundacion && <div className="ref"><i style={{ background: '#e74c7b' }} /><span>Inundación (fuera de lo habitual)</span></div>}
        <p><small>El radar no detecta bien el agua entre casas: una calle sin color puede estar inundada.</small></p>
      </>}
      {capas.servicios && Object.values(SERVICIOS).map((s) => <div key={s.letra} className="ref"><em style={{ background: s.color }}>{s.letra}</em><span>{s.nombre}</span></div>)}
      {capas.terraplenes && <div className="ref"><i style={{ background: '#5b3a1a', height: 4 }} /><span>Terraplén en OpenStreetMap (incompleto)</span></div>}

      {capas.alertas && <>
        <div className="ref"><em style={{ background: '#c8333a' }}>!</em><span>Barrio en alerta: posible ingreso de agua (estimación)</span></div>
        <div className="ref"><em style={{ background: '#d98a00' }}>!</em><span>Barrio en atención</span></div></>}
      {reportes && <div className="ref"><em style={{ background: '#e8590c' }}>!</em><span>Reporte ciudadano verificado</span></div>}
      {centros && <div className="ref"><em style={{ background: '#0f8a5f' }}>⌂</em><span>Centro de evacuados</span></div>}

      <p><small>Cotas: GEOFOR (24/12/2026), sobre MDE e IGN, en metros del hidrómetro de Puerto Formosa. Servicios: OpenStreetMap, sin verificar. Barrios: OpenStreetMap y Wikimapia (CC BY-SA).</small></p>
    </section>
  )
}
