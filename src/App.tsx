import { useEffect, useMemo, useRef, useState } from 'react'
import MapView, { type Capas } from './MapView'
import Grafico from './Grafico'
import Referencias from './Referencias'
import { SERVICIOS } from './estilos'
import { cargarClima, cargarRio, CENTRO, fmtDia, fmtFecha, json, num, usePeriodico, type Ciudad } from './data'
import { areaKm2, COTA_ALERTA, COTA_EVAC, dentro, distanciaKm, FRANJAS, RECORD_1983_FORMOSA, resumen } from './sim'

type FC<G extends GeoJSON.Geometry, P> = GeoJSON.FeatureCollection<G, P>
type Zonas = FC<GeoJSON.MultiPolygon, { clase: number }>
type Barrios = FC<GeoJSON.Point, { nombre: string; ciudad: Ciudad; franjas?: number[]; osm: string }>
type Servicios = FC<GeoJSON.Point, { nombre: string; ciudad: Ciudad; tipo: string; telefono: string; direccion: string; osm: string }>

const PESTANAS = ['Río', 'Simulador', 'Lugar', 'Emergencias', 'Clima', 'Capas'] as const
type Pestana = (typeof PESTANAS)[number]

const ICONO_PESTANA: Record<Pestana, string> = { Río: '🌊', Simulador: '🎚️', Lugar: '📍', Emergencias: '🚑', Clima: '⛅', Capas: '🗂️' }
// Altura del panel en celular: solo pestañas, media pantalla o casi completa
type Hoja = 'min' | 'medio' | 'alto'
const HOJAS: Hoja[] = ['min', 'medio', 'alto']
const NOMBRES_CAPAS: Record<keyof Capas, string> = {
  franjas: 'Cotas del terreno (GEOFOR)',
  simulacion: 'Simulación de altura (hipotética)',
  agua: 'Agua detectada el 24/12 (Sentinel-1, vía GEOFOR)',
  original: 'Mapa original de GEOFOR superpuesto',
  servicios: 'Salud, seguridad y bomberos (OSM)',
  barrios: 'Nombres de barrios (OSM)',
  terraplenes: 'Terraplenes cargados en OSM (incompleto, no es la defensa oficial)',
}
const NUMEROS = [
  ['911', 'Emergencias'], ['107', 'Emergencias médicas'], ['100', 'Bomberos'],
  ['101', 'Policía'], ['103', 'Defensa Civil'], ['106', 'Prefectura (náutica)'],
]

function useEnLinea() {
  const [on, set] = useState(navigator.onLine)
  useEffect(() => {
    const f = () => set(navigator.onLine)
    addEventListener('online', f); addEventListener('offline', f)
    return () => { removeEventListener('online', f); removeEventListener('offline', f) }
  }, [])
  return on
}

const comoLlegar = (p: number[]) => `https://www.google.com/maps/dir/?api=1&destination=${p[1]},${p[0]}`

export default function App() {
  const [ciudad, setCiudad] = useState<Ciudad>('Formosa')
  const [pestana, setPestana] = useState<Pestana>('Río')
  const [hoja, setHoja] = useState<Hoja>('min')
  const arrastre = useRef<number | null>(null)
  const [capas, setCapas] = useState<Capas>({ franjas: true, simulacion: false, agua: true, original: false, servicios: true, barrios: true, terraplenes: false })
  const [opacidad, setOpacidad] = useState(0.8)
  const [altura, setAltura] = useState<number | null>(null)
  const [punto, setPunto] = useState<[number, number] | null>(null)
  const [foco, setFoco] = useState<[number, number] | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const enLinea = useEnLinea()

  const rio = usePeriodico(`rio-${ciudad}`, () => cargarRio(ciudad), 15)
  const clima = usePeriodico(`clima-${ciudad}`, () => cargarClima(ciudad), 30)
  const zonas = usePeriodico('zonas', () => json<Zonas>('./data/zonas.geojson'), 60).data
  const barrios = usePeriodico('barrios', () => json<Barrios>('./data/barrios.geojson'), 60).data
  const servicios = usePeriodico('servicios', () => json<Servicios>('./data/servicios.geojson'), 60).data

  const ultimo = rio.data?.ultimo
  const obs = rio.data?.obs ?? []
  const delta = obs.length > 1 ? obs[obs.length - 1].v - obs[obs.length - 2].v : null
  const tendencia = delta == null ? '—' : delta > 0.01 ? '▲ Creciendo' : delta < -0.01 ? '▼ Bajando' : '► Estable'
  const prono = rio.data?.prono ?? []
  const maxProno = prono.length ? Math.max(...prono.map((p) => p.v)) : null
  const nivel = !ultimo ? 'sin' : ultimo.v >= COTA_EVAC[ciudad] ? 'evac' : ultimo.v >= COTA_ALERTA[ciudad] ? 'alerta' : 'normal'
  const antiguedadH = ultimo ? (Date.now() - Date.parse(ultimo.t)) / 3600_000 : 0
  // Diferencia entre lo medido y lo que el pronóstico daba para ese mismo día
  const delDia = ultimo && prono.find((p) => fmtDia(p.t) === fmtDia(ultimo.t))
  const sesgo = ultimo && delDia ? ultimo.v - delDia.v : 0

  const h = altura ?? (ciudad === 'Formosa' ? ultimo?.v : undefined) ?? 10
  const areas = useMemo(() => FRANJAS.map((f) =>
    areaKm2(zonas?.features.find((z) => z.properties.clase === f.clase)?.geometry.coordinates ?? [])), [zonas])
  const exp = resumen(areas, h)
  const total = areas.reduce((a, b) => a + b, 0)

  const ranking = useMemo(() => (barrios?.features ?? [])
    .filter((b) => b.properties.franjas)
    .map((b) => ({ b, ...resumen(b.properties.franjas!, h) }))
    .filter((r) => r.bajo + r.parcial > 0)
    .sort((a, z) => z.bajo - a.bajo || z.parcial - a.parcial), [barrios, h])

  const irA = (p: [number, number]) => { setPunto(p); setFoco(p); setPestana('Lugar'); setHoja('medio') }
  const abrir = () => setHoja((x) => (x === 'min' ? 'medio' : x))
  const moverHoja = (dy: number) => setHoja((x) => {
    if (Math.abs(dy) < 25) return x === 'medio' ? 'alto' : 'medio'
    return HOJAS[Math.min(2, Math.max(0, HOJAS.indexOf(x) + (dy < 0 ? 1 : -1)))]
  })
  const elegirPestana = (p: Pestana) => {
    setPestana(p); abrir()
    if (p === 'Simulador' && ciudad === 'Formosa') setCapas((c) => ({ ...c, simulacion: true }))
  }

  const franja = punto && zonas?.features.find((z) => dentro(punto, z.geometry.coordinates))?.properties.clase
  const cercanos = <T extends { geometry: GeoJSON.Point; properties: unknown }>(lista: T[], n: number) => punto
    ? lista.map((f) => ({ f, km: distanciaKm(punto, f.geometry.coordinates as [number, number]) })).sort((a, b) => a.km - b.km).slice(0, n)
    : []
  const barrioCerca = cercanos(barrios?.features ?? [], 1)[0]

  return (
    <div className="app">
      <header>
        <h1>▲ Formosa Alerta</h1>
        <select value={ciudad} onChange={(e) => { setCiudad(e.target.value as Ciudad); setPunto(null) }} aria-label="Localidad">
          <option>Formosa</option><option>Clorinda</option>
        </select>
        <div className={`estado ${nivel}`} role="status">
          {ultimo ? <>
            <strong>{num(ultimo.v)} m</strong>
            <span><span className="largo">{{ evac: 'SOBRE COTA DE EVACUACIÓN', alerta: 'ALERTA', normal: 'Bajo cota de alerta', sin: '' }[nivel]}</span><span className="corto">{{ evac: 'EVACUACIÓN', alerta: 'ALERTA', normal: 'Normal', sin: '' }[nivel]}</span> · {tendencia}</span>
            <small>{ultimo.fuente} · {fmtFecha(ultimo.t)}{antiguedadH > 12 ? ` · DATO DE HACE ${Math.round(antiguedadH)} h` : ''}</small>
          </> : <span>{rio.error ? 'No se pudo obtener la altura del río' : 'Consultando altura del río…'}</span>}
        </div>
        <a className="sos" href="tel:911">911</a>
      </header>
      {(!enLinea || rio.error) && <div className="aviso">
        {!enLinea ? 'Sin conexión. ' : 'La fuente no responde. '}
        Se muestran datos guardados{rio.consultado ? ` consultados el ${fmtFecha(rio.consultado)}` : ''}: pueden no ser actuales.
      </div>}

      <main className={`hoja-${hoja}`}>
        <div className="escena">
          <MapView ciudad={ciudad} capas={ciudad === 'Formosa' ? capas : { ...capas, simulacion: false }} altura={h} opacidad={opacidad} foco={foco}
            onClick={(p) => { setPunto(p); setPestana('Lugar'); abrir() }} />
          {capas.simulacion && ciudad === 'Formosa' && <div className="cartel">SIMULACIÓN – ESCENARIO HIPOTÉTICO ({num(h)} m). NO REPRESENTA UNA INUNDACIÓN CONFIRMADA NI UNA ORDEN OFICIAL DE EVACUACIÓN</div>}
          <Referencias ciudad={ciudad} capas={capas} />
        </div>

        <aside>
          <button className="asa" aria-label="Agrandar o achicar el panel"
            onPointerDown={(e) => { arrastre.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerUp={(e) => { if (arrastre.current != null) moverHoja(e.clientY - arrastre.current); arrastre.current = null }}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && moverHoja(0)} />
          <nav>
            {PESTANAS.map((p) => <button key={p} className={p === pestana ? 'activa' : ''} onClick={() => elegirPestana(p)}>
              <span aria-hidden="true">{ICONO_PESTANA[p]}</span>{p}</button>)}
          </nav>
          <div className="panel">

            {pestana === 'Río' && <>
              <h2>Río Paraguay en {ciudad === 'Formosa' ? 'Puerto Formosa' : 'Puerto Pilcomayo (Clorinda)'}</h2>
              <div className="tarjetas">
                <div><small>Alerta</small><b>{num(COTA_ALERTA[ciudad])} m</b></div>
                <div><small>Evacuación</small><b>{num(COTA_EVAC[ciudad])} m</b></div>
                <div><small>Variación diaria</small><b>{delta == null ? '—' : `${delta > 0 ? '+' : ''}${num(delta)} m`}</b></div>
              </div>
              <Grafico obs={obs} prono={prono} lineas={[
                { v: COTA_EVAC[ciudad], nombre: 'Evacuación', color: '#ff6b6b' },
                ...(ciudad === 'Formosa' ? [{ v: RECORD_1983_FORMOSA, nombre: 'Récord 1983', color: '#d68cff' }] : []),
              ]} />
              <h3>Pronóstico oficial (INA)</h3>
              {prono.length ? <>
                {sesgo > 0.2 && <p className="nota fuerte">Atención: el río se midió {num(sesgo)} m por encima de lo que este pronóstico daba para ese día. Puede subir más de lo que indica la tabla.</p>}
                <table><thead><tr><th>Día</th><th>Esperado</th><th>Banda</th></tr></thead><tbody>
                  {prono.map((p) => <tr key={p.t}><td>{fmtDia(p.t)}</td><td><b>{num(p.v)}</b></td><td>{num(p.lo)} – {num(p.hi)}</td></tr>)}
                </tbody></table>
                <p className="nota">Emitido el {fmtFecha(rio.data!.emitido!)}. Valores en metros del hidrómetro.</p>
              </> : <p>No hay pronóstico disponible.</p>}
            </>}

            {pestana === 'Simulador' && (ciudad === 'Clorinda'
              ? <><h2>Simulador no disponible en Clorinda</h2><p>No contamos con un relevamiento de cotas de Clorinda referido a su hidrómetro. Un modelo satelital de 30 m tiene un error vertical de varios metros y daría resultados engañosos.</p></>
              : <>
                <h2>¿Qué pasa si el río llega a…?</h2>
                <div className="control">
                  <input type="range" min="7" max="12.5" step="0.01" value={h} onChange={(e) => setAltura(+e.target.value)} aria-label="Altura hipotética" />
                  <input type="number" min="7" max="12.5" step="0.05" value={h} onChange={(e) => e.target.value && setAltura(+e.target.value)} /> m
                </div>
                <div className="botones">
                  <button onClick={() => setAltura(null)}>Actual</button>
                  {maxProno && <button onClick={() => setAltura(+maxProno.toFixed(2))}>Máx. pronosticado {num(maxProno)}</button>}
                  <button onClick={() => setAltura(RECORD_1983_FORMOSA)}>Récord 1983</button>
                  <button onClick={() => setAltura(11.7)}>11,70</button>
                  <button onClick={() => setAltura(12.2)}>12,20</button>
                </div>
                <div className="tarjetas">
                  <div><small>Franjas enteras bajo esa cota</small><b>{num(exp.bajo, 1)} km²</b></div>
                  <div><small>Franja parcialmente bajo</small><b>hasta {num(exp.parcial, 1)} km²</b></div>
                  <div><small>Área cartografiada</small><b>{num(total, 1)} km²</b></div>
                </div>
                <p className="nota">Azul oscuro: toda la franja tiene cota menor. Azul claro: solo una parte. <b>Estar bajo la cota no significa estar inundado</b>: las defensas, el drenaje y las bombas cambian el resultado. No se calculan profundidad, velocidad ni tiempos.</p>
                <h3>Barrios con terreno bajo esa cota</h3>
                <table><thead><tr><th>Barrio</th><th>Bajo</th><th>Parcial</th></tr></thead><tbody>
                  {ranking.map(({ b, bajo, parcial }) => <tr key={b.properties.osm} className="fila" onClick={() => irA(b.geometry.coordinates as [number, number])}>
                    <td>{b.properties.nombre}</td><td>{bajo}%</td><td>{parcial}%</td></tr>)}
                </tbody></table>
                <p className="nota">Porcentajes en un radio de 300 m del punto de referencia del barrio en OpenStreetMap (no son límites oficiales).</p>
              </>)}

            {pestana === 'Lugar' && <>
              <h2>Consultar un lugar</h2>
              <input list="lugares" placeholder="Buscar barrio…" value={busqueda} onChange={(e) => {
                setBusqueda(e.target.value)
                const b = barrios?.features.find((f) => f.properties.nombre === e.target.value && f.properties.ciudad === ciudad)
                if (b) irA(b.geometry.coordinates as [number, number])
              }} />
              <datalist id="lugares">{barrios?.features.filter((b) => b.properties.ciudad === ciudad).map((b) => <option key={b.properties.osm} value={b.properties.nombre} />)}</datalist>
              {!punto ? <p>Tocá el mapa o buscá un barrio.</p> : <>
                <p className="nota">{punto[1].toFixed(5)}, {punto[0].toFixed(5)}{barrioCerca && barrioCerca.km < 1 ? ` · cerca de ${barrioCerca.f.properties.nombre}` : ''}</p>
                {franja ? <div className="franja" style={{ borderColor: FRANJAS[franja - 1].color }}>
                  <b>Cota del terreno: {FRANJAS[franja - 1].rango}</b>
                  <span>{FRANJAS[franja - 1].texto}</span>
                  <small>Según GEOFOR (24/12/2026). Precisión aproximada: el borde entre franjas puede variar varias decenas de metros.</small>
                </div> : <p><b>Sin información de cota para este punto.</b> No significa que sea seguro.</p>}
                {franja && ciudad === 'Formosa' && ultimo && FRANJAS[franja - 1].min < ultimo.v &&
                  <p className="nota fuerte">En esta franja hay terreno más bajo que la altura actual del río ({num(ultimo.v)} m). Depende de la defensa y del bombeo: seguí las indicaciones de Defensa Civil (103).</p>}
                <h3>Servicios más cercanos</h3>
                <ul>{cercanos(servicios?.features ?? [], 5).map(({ f, km }) => <li key={f.properties.osm}>
                  <b>{f.properties.nombre}</b><br /><small>{SERVICIOS[f.properties.tipo]?.nombre} · {num(km, 1)} km en línea recta</small><br />
                  <a href={comoLlegar(f.geometry.coordinates)} target="_blank" rel="noreferrer">Cómo llegar</a>
                  {f.properties.telefono && <> · <a href={`tel:${f.properties.telefono.split(';')[0]}`}>{f.properties.telefono.split(';')[0]}</a></>}
                </li>)}</ul>
                <p className="nota">«Cómo llegar» no tiene en cuenta calles cortadas o anegadas.</p>
              </>}
            </>}

            {pestana === 'Emergencias' && <>
              <h2>Teléfonos</h2>
              <div className="numeros">{NUMEROS.map(([n, d]) => <a key={n} href={`tel:${n}`}><b>{n}</b><span>{d}</span></a>)}</div>
              <h3>Centros de evacuados</h3>
              {ciudad === 'Clorinda' ? <>
                <p><a href="tel:+543718688787"><b>Comando de Emergencia Clorinda: 3718 688787</b></a> (24 h)</p>
                <ul><li>Polideportivo del barrio Cooperativo (llamar antes)</li><li>EPEP N.º 410</li><li>EPEP N.º 397</li></ul>
                <p className="nota fuerte">Información tomada de notas de prensa de diciembre de 2026, sin verificación con el organismo. No se conoce su capacidad actual. Llamá antes de trasladarte.</p>
              </> : <p className="nota fuerte">Todavía no tenemos un listado verificado de centros en Formosa Capital. Consultá al 103 (Defensa Civil) o al 911.</p>}
              <h3>Salud, seguridad y bomberos en {ciudad}</h3>
              <ul>{servicios?.features.filter((s) => s.properties.ciudad === ciudad).sort((a, b) => a.properties.tipo.localeCompare(b.properties.tipo)).map((s) =>
                <li key={s.properties.osm}>
                  <button className="enlace" onClick={() => irA(s.geometry.coordinates as [number, number])}>{s.properties.nombre}</button>
                  <br /><small>{SERVICIOS[s.properties.tipo]?.nombre} {s.properties.direccion && `· ${s.properties.direccion}`}</small>
                  {s.properties.telefono && <><br /><a href={`tel:${s.properties.telefono.split(';')[0]}`}>{s.properties.telefono}</a></>}
                </li>)}</ul>
              <p className="nota">Fuente: OpenStreetMap (colaborativa). No verificado con cada institución; el estado operativo no se conoce.</p>
            </>}

            {pestana === 'Clima' && <>
              <h2>Tiempo en {ciudad}</h2>
              {clima.data ? <>
                <div className="tarjetas">
                  <div><small>Temperatura</small><b>{num(clima.data.current.temperature_2m, 1)} °C</b></div>
                  <div><small>Sensación</small><b>{num(clima.data.current.apparent_temperature, 1)} °C</b></div>
                  <div><small>Humedad</small><b>{clima.data.current.relative_humidity_2m}%</b></div>
                  <div><small>Viento</small><b>{num(clima.data.current.wind_speed_10m, 0)} km/h</b><small>desde {clima.data.current.wind_direction_10m}°</small></div>
                  <div><small>Lluvia próximas 24 h</small><b>{num((() => {
                    const i = Math.max(0, clima.data.hourly.time.findIndex((t) => Date.parse(`${t}-03:00`) >= Date.now()))
                    return clima.data.hourly.precipitation.slice(i, i + 24).reduce((a, b) => a + b, 0)
                  })(), 1)} mm</b></div>
                </div>
                <table><thead><tr><th>Día</th><th>Mín/Máx</th><th>Lluvia</th><th>Prob.</th></tr></thead><tbody>
                  {clima.data.daily.time.map((d, i) => <tr key={d}><td>{fmtDia(d)}</td>
                    <td>{Math.round(clima.data!.daily.temperature_2m_min[i])}° / {Math.round(clima.data!.daily.temperature_2m_max[i])}°</td>
                    <td>{num(clima.data!.daily.precipitation_sum[i], 1)} mm</td><td>{clima.data!.daily.precipitation_probability_max[i]}%</td></tr>)}
                </tbody></table>
                <p className="nota">Modelo numérico de Open-Meteo, consultado el {fmtFecha(clima.consultado!)}. No es el pronóstico oficial. <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noreferrer">Alertas del SMN</a>. La lluvia local no reemplaza al pronóstico del río.</p>
              </> : <p>{clima.error ? 'No se pudo consultar el tiempo.' : 'Consultando…'}</p>}
            </>}

            {pestana === 'Capas' && <>
              <h2>Capas del mapa</h2>
              {(Object.keys(NOMBRES_CAPAS) as (keyof Capas)[]).map((k) => <label key={k} className="capa">
                <input type="checkbox" checked={capas[k]} onChange={(e) => setCapas({ ...capas, [k]: e.target.checked })} /> {NOMBRES_CAPAS[k]}
              </label>)}
              {capas.original && <label className="capa">Opacidad <input type="range" min="0.1" max="1" step="0.05" value={opacidad} onChange={(e) => setOpacidad(+e.target.value)} /></label>}
              <h3>Referencias</h3>
              {FRANJAS.map((f) => <div key={f.clase} className="ref"><i style={{ background: f.color }} /> {f.rango}: {f.texto}</div>)}
              <button onClick={() => setFoco([...CENTRO[ciudad]])}>Volver a {ciudad}</button>
              <p className="nota">Cotas: elaboración de la Asociación de Geógrafos de Formosa (GEOFOR) sobre MDE y puntos de nivelación del IGN, vectorizada desde su mapa publicado. Río: INA y Prefectura Naval. Esta herramienta no reemplaza a los organismos oficiales de emergencia.</p>
            </>}
          </div>
        </aside>
      </main>
    </div>
  )
}
