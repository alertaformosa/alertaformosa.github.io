import { useState } from 'react'
import { fmtDia, num, type Prono, type Punto } from './data'

type Linea = { v: number; nombre: string; color: string }

export default function Grafico({ obs, prono, lineas }: { obs: Punto[]; prono: Prono[]; lineas: Linea[] }) {
  const [sel, setSel] = useState<{ t: string; v: number; tipo: string } | null>(null)
  const todos = [...obs, ...prono]
  if (todos.length < 2) return <p>Sin serie disponible.</p>
  const W = 340, H = 190, L = 30, B = 18
  const t0 = Math.min(...todos.map((p) => Date.parse(p.t))), t1 = Math.max(...todos.map((p) => Date.parse(p.t)))
  const vals = [...obs.map((p) => p.v), ...prono.flatMap((p) => [p.lo, p.hi]), ...lineas.map((l) => l.v)]
  const y0 = Math.floor(Math.min(...vals) - 0.2), y1 = Math.ceil(Math.max(...vals) + 0.2)
  const x = (t: string) => L + ((Date.parse(t) - t0) / (t1 - t0)) * (W - L - 4)
  const y = (v: number) => (H - B) - ((v - y0) / (y1 - y0)) * (H - B - 6)
  const path = (ps: { t: string; v: number }[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)},${y(p.v)}`).join('')
  const banda = prono.length
    ? path(prono.map((p) => ({ t: p.t, v: p.hi }))) + [...prono].reverse().map((p) => `L${x(p.t)},${y(p.lo)}`).join('') + 'Z'
    : ''
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Altura del río observada y pronosticada">
        {Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map((v) => (
          <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className="grilla" /><text x={L - 4} y={y(v) + 3} textAnchor="end">{v} m</text></g>
        ))}
        {lineas.map((l) => (
          <g key={l.nombre}><line x1={L} x2={W} y1={y(l.v)} y2={y(l.v)} stroke={l.color} strokeDasharray="4 3" />
            <text x={L + 3} y={y(l.v) - 2} style={{ fill: l.color }}>{l.nombre} {num(l.v)}</text></g>
        ))}
        <path d={banda} fill="#ffb020" opacity="0.22" />
        <path d={path(obs)} fill="none" stroke="#4aa8ff" strokeWidth="2.2" />
        <path d={path(prono)} fill="none" stroke="#ffb020" strokeWidth="2.2" strokeDasharray="5 3" />
        {[...obs.map((p) => ({ ...p, tipo: 'Observado' })), ...prono.map((p) => ({ ...p, tipo: 'Pronóstico INA' }))].map((p) => (
          <circle key={p.tipo + p.t} cx={x(p.t)} cy={y(p.v)} r="4" fill="transparent" onMouseEnter={() => setSel(p)} onClick={() => setSel(p)} />
        ))}
        <text x={L} y={H - 4}>{fmtDia(new Date(t0).toISOString())}</text>
        <text x={W} y={H - 4} textAnchor="end">{fmtDia(new Date(t1).toISOString())}</text>
      </svg>
      <figcaption>
        <span style={{ color: '#4aa8ff' }}>● Observado</span> <span style={{ color: '#ffb020' }}>● Pronóstico INA y banda de error</span>
        <br />{sel ? `${sel.tipo} ${fmtDia(sel.t)}: ${num(sel.v)} m` : 'Tocá la curva para ver un valor.'}
      </figcaption>
    </figure>
  )
}
