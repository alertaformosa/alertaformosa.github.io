import { useEffect, useMemo, useRef, useState } from 'react'
import MapView, { type Capas } from './MapView'
import MiPlan from './MiPlan'
import Grafico from './Grafico'
import Lluvia from './Lluvia'
import Marcas, { MARCAS } from './Marcas'
import Vigilancia from './Vigilancia'
import Referencias from './Referencias'
import { SERVICIOS } from './estilos'
import { conAguaCerca, ultimaPasada } from './gfm'
import { CATEGORIAS, cargarComunidad, ESTADOS_CENTRO } from './backend'
import { Cuenca, Fecha, Guia, Icono, Instalar, InvitarInstalar, Reportar } from './paneles'
import { Enlaces } from './Enlaces'
import TarjetaRio from './TarjetaRio'
import { cargarClima, cargarRio, CENTRO, fmtDia, fmtFecha, json, num, usePeriodico, type Ciudad, type Rio } from './data'
import { areaKm2, COTA_ALERTA, COTA_EVAC, dentro, distanciaKm, FRANJAS, RECORD_1983_FORMOSA, resumen, variacion24, estacionado, vigilar, type BarrioDatos } from './sim'

type FC<G extends GeoJSON.Geometry, P> = GeoJSON.FeatureCollection<G, P>
type Zonas = FC<GeoJSON.MultiPolygon, { clase: number }>
type Barrios = FC<GeoJSON.Point, BarrioDatos & { ciudad: Ciudad }>
type Servicios = FC<GeoJSON.Point, { nombre: string; ciudad: Ciudad; tipo: string; telefono: string; direccion: string; osm: string }>

const PESTANAS = ['Inicio', 'Simulador', 'Reportar', 'Emergencias', 'Más'] as const
const SECCIONES = ['Mi plan', 'Río', 'Cuenca', 'Clima', 'Lugar', 'Guía', 'Capas'] as const
type Pestana = (typeof PESTANAS)[number] | (typeof SECCIONES)[number]

const ICONOS: Record<Pestana, string> = {
  Inicio: 'house-door', Simulador: 'sliders', Reportar: 'megaphone', Emergencias: 'telephone-plus', Más: 'grid',
  'Mi plan': 'backpack2', Río: 'graph-up', Cuenca: 'water', Clima: 'cloud-sun', Lugar: 'geo-alt', Guía: 'life-preserver', Capas: 'layers',
}
const DETALLE: Record<(typeof SECCIONES)[number], string> = {
  'Mi plan': 'Mochila y «Estoy a salvo»', Río: 'Altura y pronóstico', Cuenca: 'Río arriba y abajo', Clima: 'Lluvia y tiempo',
  Lugar: 'Cota de una zona', Guía: 'Qué hacer', Capas: 'Elegir qué ver',
}
// Escenario compartido por enlace (?c=Clorinda, ?altura=10.73, ?p=lat,lon)
const enlace = new URLSearchParams(location.search)
const volviAInicio = (() => {
  try { const v = sessionStorage.getItem('inicio') === '1'; sessionStorage.removeItem('inicio'); return v } catch { return false }
})()
const irAInicio = () => {
  try { sessionStorage.setItem('inicio', '1') } catch { /* sin almacenamiento */ }
  location.assign(location.pathname)
}
const alturaInicial = Number(enlace.get('altura')) >= 7 && Number(enlace.get('altura')) <= 12.5 ? Number(enlace.get('altura')) : null
// Altura del panel en celular: solo pestañas, media pantalla o casi completa
type Hoja = 'min' | 'medio' | 'alto'
const HOJAS: Hoja[] = ['min', 'medio', 'alto']
const NOMBRES_CAPAS: Record<keyof Capas, string> = {
  franjas: 'Cotas del terreno (GEOFOR)',
  simulacion: 'Simulación de altura (hipotética)',
  agua: 'Agua vista por satélite (última pasada de Sentinel-1)',
  inundacion: 'Inundación: agua fuera de lo habitual (Sentinel-1)',
  original: 'Mapa original de GEOFOR superpuesto',
  servicios: 'Salud, seguridad y bomberos (OSM)',
  barrios: 'Nombres de barrios (OSM)',
  alertas: 'Barrios con posible ingreso de agua (estimación)',
  terraplenes: 'Terraplenes cargados en OSM (incompleto, no es la defensa oficial)',
}
const NUMEROS = [
  ['911', 'Emergencias'], ['107', 'Emergencias médicas'], ['100', 'Bomberos'],
  ['101', 'Policía'], ['103', 'Defensa Civil'], ['106', 'Prefectura (náutica)'],
]

const esUrgente = (nivel: string) => nivel === 'alerta' || nivel === 'emergencia'
const Pie = ({ a }: { a: { nivel: string; fuente: string; creado: string } }) =>
  <small>{a.nivel.toUpperCase()} · {a.fuente}{/^\d{2}\/\d{2}\/\d{4}$/.test(a.fuente) ? null : <> · <Fecha t={a.creado} /></>}</small>

function useEnLinea() {
  const [on, set] = useState(navigator.onLine)
  useEffect(() => {
    const f = () => set(navigator.onLine)
    addEventListener('online', f); addEventListener('offline', f)
    return () => { removeEventListener('online', f); removeEventListener('offline', f) }
  }, [])
  return on
}

// Evolución de los últimos días, sin ejes: el detalle está en la sección Río
function Curva({ valores }: { valores: number[] }) {
  if (valores.length < 3) return null
  const min = Math.min(...valores), rango = Math.max(...valores) - min || 1
  const puntos = valores.map((v, i) => `${(i / (valores.length - 1)) * 100},${36 - ((v - min) / rango) * 32}`).join(' ')
  return <svg className="curva" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Evolución de los últimos 14 días">
    <polygon points={`0,40 ${puntos} 100,40`} /><polyline points={puntos} />
  </svg>
}

const comoLlegar = (p: number[]) => `https://www.google.com/maps/dir/?api=1&destination=${p[1]},${p[0]}`

export default function App() {
  const [ciudad, setCiudad] = useState<Ciudad>(enlace.get('c') === 'Clorinda' ? 'Clorinda' : 'Formosa')
  const [pestana, setPestana] = useState<Pestana>(alturaInicial ? 'Simulador' : 'Inicio')
  const [hoja, setHoja] = useState<Hoja>(innerWidth < 900 && !alturaInicial && !volviAInicio ? 'min' : 'medio')
  const arrastre = useRef<number | null>(null)
  const [capas, setCapas] = useState<Capas>({ franjas: true, simulacion: alturaInicial != null, agua: true, inundacion: false, alertas: true, original: false, servicios: true, barrios: true, terraplenes: false })
  const [opacidad, setOpacidad] = useState(0.8)
  const [altura, setAltura] = useState<number | null>(alturaInicial)
  const [animando, setAnimando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [punto, setPunto] = useState<[number, number] | null>(null)
  const [foco, setFoco] = useState<[number, number] | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [tarjeta, setTarjeta] = useState(false)
  const enLinea = useEnLinea()
  const [satelite, setSatelite] = useState(() => { try { return localStorage.getItem('base') === 'satelite' } catch { return false } })
  useEffect(() => { try { localStorage.setItem('base', satelite ? 'satelite' : 'mapa') } catch { /* sin almacenamiento */ } }, [satelite])

  const rio = usePeriodico<Rio>(`rio-${ciudad}`, (previo, avance) => cargarRio(ciudad, previo, avance), 15)
  const clima = usePeriodico(`clima-${ciudad}`, () => cargarClima(ciudad), 30)
  const zonas = usePeriodico('zonas', () => json<Zonas>('./data/zonas.geojson'), 60).data
  const barrios = usePeriodico('barrios', () => json<Barrios>('./data/barrios.geojson'), 60).data
  const servicios = usePeriodico('servicios', () => json<Servicios>('./data/servicios.geojson'), 60).data

  const comunidad = usePeriodico('comunidad', cargarComunidad, 3)
  const reportes = comunidad.data?.reportes ?? []
  const centros = (comunidad.data?.centros ?? []).filter((c) => c.ciudad === ciudad)
  const avisos = (comunidad.data?.avisos ?? []).filter((a) => a.ciudad === ciudad || a.ciudad === 'Ambas')
  const fechaAgua = usePeriodico(`gfm-${ciudad}`, () => ultimaPasada(ciudad), 30).data
  const ultimo = rio.data?.ultimo
  const obs = rio.data?.obs ?? []
  const delta = obs.length > 1 ? obs[obs.length - 1].v - obs[obs.length - 2].v : null
  // Variación calculada con las lecturas de Prefectura que el proyecto va guardando
  const historial = usePeriodico('historial', () => json<Record<string, [string, number][]>>('./data/historial.json'), 15).data
  const cambio = ultimo?.fuente.startsWith('Prefectura') ? variacion24(historial?.[ciudad.toLowerCase()] ?? [], ultimo) : null
  const ref = cambio ? cambio.cm / 100 : delta
  const quieto = !!ultimo?.fuente.startsWith('Prefectura') && estacionado(historial?.[ciudad.toLowerCase()] ?? [], ultimo)
  const tendencia = quieto ? '► Estacionado' : ref == null ? '—' : ref > 0.01 ? '▲ Creciendo' : ref < -0.01 ? '▼ Bajando' : '► Estable'
  const curva = ultimo ? [...obs.slice(-14).map((o) => o.v), ultimo.v] : []
  const prono = rio.data?.prono ?? []
  const maxProno = prono.length ? Math.max(...prono.map((p) => p.v)) : null
  const nivel = !ultimo ? 'sin' : ultimo.v >= COTA_EVAC[ciudad] ? 'evac' : ultimo.v >= COTA_ALERTA[ciudad] ? 'alerta' : 'normal'
  const antiguedadH = ultimo ? (Date.now() - Date.parse(ultimo.t)) / 3600_000 : 0
  // Diferencia entre lo medido y lo que el pronóstico daba para ese mismo día
  const delDia = ultimo && prono.find((p) => fmtDia(p.t) === fmtDia(ultimo.t))
  const sesgo = ultimo && delDia ? ultimo.v - delDia.v : 0

  const deCiudad = (barrios?.features ?? []).filter((b) => b.properties.ciudad === ciudad)
    .map((b) => ({ punto: b.geometry.coordinates as [number, number], p: b.properties }))
  const satBarrios = usePeriodico(`sat-${ciudad}-${fechaAgua}-${deCiudad.length}`, () => fechaAgua && deCiudad.length
    ? conAguaCerca(fechaAgua, deCiudad.map((b) => ({ id: b.p.osm, punto: b.punto }))) : Promise.resolve([]), 30).data
  // Las cotas solo existen para Formosa; en Clorinda se usa únicamente el satélite
  const vigilados = vigilar(deCiudad, ciudad === 'Formosa' ? ultimo?.v : undefined, satBarrios ?? [])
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

  // Animación de cotas (~1 m por segundo). No representa la velocidad ni la propagación real del agua.
  useEffect(() => {
    if (!animando) return
    const id = setInterval(() => setAltura((a) => Math.min(+((a ?? 9) + 0.05).toFixed(2), 12.2)), 50)
    return () => clearInterval(id)
  }, [animando])
  useEffect(() => { if (animando && h >= 12.2) setAnimando(false) }, [animando, h])
  const animar = () => {
    if (!animando) { setAltura(9); setCapas((c) => ({ ...c, simulacion: true })) }
    setAnimando(!animando)
  }

  const ubicar = (despues: (p: [number, number]) => void) => {
    setAviso('Buscando tu ubicación…')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const p: [number, number] = [coords.longitude, coords.latitude]
      const cerca = (['Formosa', 'Clorinda'] as const).find((c) => distanciaKm(p, CENTRO[c]) < 20)
      if (!cerca) return setAviso('Estás fuera de Formosa Capital y Clorinda.')
      setAviso(''); setCiudad(cerca); despues(p)
    }, () => setAviso('No pudimos obtener tu ubicación. Tocá tu zona en el mapa.'), { enableHighAccuracy: true, timeout: 15000 })
  }

  const compartir = async () => {
    const q = new URLSearchParams({ c: ciudad, ...(capas.simulacion && ciudad === 'Formosa' ? { altura: h.toFixed(2) } : {}) })
    const url = `${location.origin}${location.pathname}?${q}`
    const text = capas.simulacion && ciudad === 'Formosa'
      ? `Simulación (hipotética): terreno bajo ${num(h)} m en Formosa`
      : `Río Paraguay en ${ciudad}: ${ultimo ? `${num(ultimo.v)} m (${fmtFecha(ultimo.t)})` : 'ver altura'}`
    try {
      if (navigator.share) await navigator.share({ title: 'AlertaFormosa', text, url })
      else { await navigator.clipboard.writeText(`${text} ${url}`); setAviso('Enlace copiado.') }
    } catch { /* el usuario canceló */ }
  }

  const widget = ultimo && <button className={`widget-rio ${nivel}`} onClick={() => setTarjeta(true)}>
    <span><small>Río en {ciudad} · {fmtFecha(ultimo.t)}</small><strong>{num(ultimo.v)} m</strong></span>
    <span className="accion"><span><Icono n="whatsapp" /> <Icono n="instagram" /></span>Compartir en tu estado</span>
  </button>

  const irA = (p: [number, number]) => { setPunto(p); setFoco(p); setPestana('Lugar'); setHoja('medio') }
  const abrir = () => setHoja((x) => (x === 'min' ? 'medio' : x))
  const moverHoja = (dy: number) => setHoja((x) => {
    if (Math.abs(dy) < 25) return x === 'medio' ? 'alto' : 'medio'
    return HOJAS[Math.min(2, Math.max(0, HOJAS.indexOf(x) + (dy < 0 ? 1 : -1)))]
  })
  const elegirPestana = (p: Pestana) => {
    setPestana(p); abrir(); setAviso('')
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
        <div className="marca"><span aria-hidden="true"><Icono n="water" /></span><div><h1>AlertaFormosa</h1><small>Río, terreno y emergencias</small></div></div>
        <div className="titulo">
          <h2>Río Paraguay en {ciudad}</h2>
          {ultimo && <small>Puerto {ciudad === 'Formosa' ? 'Formosa' : 'Pilcomayo'} · {ultimo.fuente} · {fmtFecha(ultimo.t)}{antiguedadH > 12 ? ` · DATO DE HACE ${Math.round(antiguedadH)} h` : ''}</small>}
        </div>
        <select value={ciudad} onChange={(e) => { setCiudad(e.target.value as Ciudad); setPunto(null) }} aria-label="Localidad">
          <option>Formosa</option><option>Clorinda</option>
        </select>
        {ultimo && <button className="boton-estados" onClick={() => setTarjeta(true)}><Icono n="whatsapp" /> <Icono n="instagram" /> <span>Compartir<span className="largo"> en tu estado</span></span></button>}
        <a className="sos" href="tel:911"><Icono n="telephone-fill" /> 911</a>
        <div className={`indicadores ${nivel}`} role="status">
          {ultimo ? <>
            <div className="kpi actual">
              <div>
                <small>Altura actual</small>
                <strong>{num(ultimo.v)} m</strong>
                <span className="situacion">{{ evac: 'Sobre cota de evacuación', alerta: 'En alerta', normal: 'Bajo cota de alerta', sin: '' }[nivel]}</span>
              </div>
              <Curva valores={curva} />
            </div>
            <div className={`kpi tendencia ${tendencia.split(' ')[1]?.toLowerCase() ?? ''}`}>
              <small>Tendencia</small>
              <b>{tendencia}</b>
              <i title={cambio ? `Contra ${num(cambio.antes[1])} m del ${fmtFecha(cambio.antes[0])} (Prefectura)` : undefined}>{cambio ? `${cambio.cm > 0 ? '+' : ''}${cambio.cm} cm en ${cambio.horas} h` : ' '}</i>
            </div>
            {MARCAS[ciudad].filter((m) => m.nombre === 'Evacuación' || m.nombre.includes('1983')).reverse().map((m) => {
              const d = Math.round((ultimo.v - m.v) * 100)
              return <div key={m.nombre} className="kpi">
                <small><em style={{ background: m.color }} />{m.nombre.split(' (')[0]}</small>
                <b>{num(m.v)} m</b>
                <i>{d > 0 ? <><span className="largo">{m.nombre === 'Evacuación' ? 'superada' : 'superado'} por {d} cm</span><span className="corto">{d} cm arriba</span></> : `faltan ${-d} cm`}</i>
              </div>
            })}
          </> : <div className="kpi">{rio.error ? 'No se pudo obtener la altura del río' : 'Consultando altura del río…'}</div>}
        </div>
        <Enlaces clase="en-cabecera" />
      </header>
      {(!enLinea || rio.error) && <div className="aviso">
        {!enLinea ? 'Sin conexión. ' : 'La fuente no responde. '}
        Se muestran datos guardados{rio.consultado ? ` consultados el ${fmtFecha(rio.consultado)}` : ''}: pueden no ser actuales.
      </div>}

      <main className={`hoja-${hoja}`}>
        <div className="escena">
          <InvitarInstalar />
          <MapView ciudad={ciudad} capas={ciudad === 'Formosa' ? capas : { ...capas, simulacion: false }} altura={h} opacidad={opacidad} foco={foco} reportes={reportes} centros={centros} satelite={satelite} fechaAgua={fechaAgua} vigilados={capas.alertas ? vigilados : []}
            onClick={(p) => { setPunto(p); if (pestana !== 'Reportar') setPestana('Lugar'); abrir() }} />
          {capas.simulacion && ciudad === 'Formosa' && <div className="cartel">SIMULACIÓN – ESCENARIO HIPOTÉTICO ({num(h)} m). NO REPRESENTA UNA INUNDACIÓN CONFIRMADA NI UNA ORDEN OFICIAL DE EVACUACIÓN</div>}
          {animando && ciudad === 'Formosa' && <div className="contador" aria-hidden="true"><Icono n="arrow-up" /> {num(h)} m</div>}
          <button className="boton-base" onClick={() => setSatelite(!satelite)} aria-pressed={satelite}>
            <Icono n={satelite ? 'map' : 'globe-americas'} /> {satelite ? 'Mapa' : 'Satélite'}</button>
          <Referencias ciudad={ciudad} capas={capas} fechaAgua={fechaAgua} reportes={reportes.length > 0} centros={centros.some((c) => c.lat != null)} />
        </div>

        <aside>
          <button className="asa" aria-label="Agrandar o achicar el panel"
            onPointerDown={(e) => { arrastre.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerUp={(e) => { if (arrastre.current != null) moverHoja(e.clientY - arrastre.current); arrastre.current = null }}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && moverHoja(0)} />
          <nav>
            {PESTANAS.map((p) => <button key={p} className={`${p === 'Más' ? 'mas' : ''} ${p === pestana || (p === 'Más' && (SECCIONES as readonly string[]).includes(pestana)) ? 'activa' : ''}`} onClick={() => p === 'Inicio' ? irAInicio() : elegirPestana(p)}>
              <Icono n={ICONOS[p]} />{p}</button>)}
            <span className="grupo">Información</span>
            {SECCIONES.map((x) => <button key={x} className={`solo-pc ${x === pestana ? 'activa' : ''}`} onClick={() => elegirPestana(x)}><Icono n={ICONOS[x]} />{x}</button>)}
          </nav>
          <div className="panel">

            {pestana === 'Inicio' && <>
              {/* Los avisos urgentes quedan arriba y abiertos; los informativos van plegados */}
              {avisos.filter((a) => esUrgente(a.nivel)).map((a) => <article key={a.id} className={`alerta nivel-${a.nivel}`}>
                <b><Icono n="exclamation-triangle-fill" /> {a.titulo}</b><p>{a.texto}</p><Pie a={a} /></article>)}
              <Enlaces clase="en-panel" />
              {widget}
              {clima.data && <Lluvia ciudad={ciudad} clima={clima.data} consultado={clima.consultado!} verMas={() => elegirPestana('Clima')} />}
              {avisos.filter((a) => !esUrgente(a.nivel)).map((a) => <details key={a.id} className={`alerta nivel-${a.nivel}`}>
                <summary><Icono n="info-circle-fill" /> {a.titulo}</summary><p>{a.texto}</p><Pie a={a} /></details>)}
              <div className={`resumen ${nivel}`}>
                <p>{{ evac: `El río está por encima del nivel de evacuación (${num(COTA_EVAC[ciudad])} m).`, alerta: 'El río está en nivel de alerta.', normal: 'El río está por debajo del nivel de alerta.', sin: 'Sin dato de altura del río.' }[nivel]}</p>
                {maxProno && ultimo && maxProno > ultimo.v && <p>El pronóstico oficial llega hasta <b>{num(maxProno)} m</b> en los próximos días.</p>}
              </div>
              {ultimo && barrios && <Vigilancia barrios={vigilados} fechaAgua={fechaAgua} ir={irA} />}
              {ultimo && <Marcas ciudad={ciudad} actual={ultimo.v} />}
              <button className="principal ancho grande" onClick={() => ubicar(irA)}><Icono n="geo-alt-fill" /> ¿Cómo está mi zona?</button>
              {aviso && <p className="nota fuerte" role="status">{aviso}</p>}
              <button className="ancho grande" onClick={() => elegirPestana('Mi plan')}><Icono n="backpack2" /> Mi plan de evacuación</button>
              <div className="accesos">
                <button onClick={() => elegirPestana('Reportar')}><Icono n="megaphone" />Reportar</button>
                <button onClick={() => elegirPestana('Emergencias')}><Icono n="telephone" />Teléfonos</button>
                <button onClick={() => elegirPestana('Guía')}><Icono n="life-preserver" />Qué hacer</button>
                <button onClick={() => elegirPestana('Río')}><Icono n="graph-up" />El río</button>
                <button onClick={compartir}><Icono n="share" />Compartir</button>
                <a href={`https://wa.me/?text=${encodeURIComponent('Altura del río y zonas bajas en Formosa y Clorinda: https://alertaformosa.com.ar/')}`} target="_blank" rel="noreferrer"><Icono n="whatsapp" />WhatsApp</a>
              </div>
              <Instalar />
              <p className="nota">Herramienta ciudadana, no oficial. No reemplaza a Defensa Civil ni a Prefectura.</p>
              <p className="nota creditos">Desarrollado por <a href="https://www.instagram.com/alecano.elpela/" target="_blank" rel="noreferrer">Lic. Alejandro Cano</a></p>
            </>}

            {pestana === 'Más' && <div className="accesos">
              {SECCIONES.map((x) => <button key={x} onClick={() => elegirPestana(x)}><Icono n={ICONOS[x]} />{x}<small>{DETALLE[x]}</small></button>)}
            </div>}
            {pestana === 'Mi plan' && <MiPlan />}
            {pestana === 'Cuenca' && <Cuenca />}
            {pestana === 'Guía' && <Guia />}
            {pestana === 'Reportar' && <>
              <Reportar punto={punto} ubicar={() => ubicar((p) => { setPunto(p); setFoco(p) })} disponible={comunidad.data ? true : comunidad.error ? false : null} />
              {aviso && <p className="nota fuerte" role="status">{aviso}</p>}
              {reportes.length > 0 && <><h3>Reportes verificados</h3>
                <ul>{reportes.slice(0, 30).map((r) => <li key={r.id}><button className="enlace" onClick={() => setFoco([r.lon, r.lat])}>{CATEGORIAS[r.categoria]}</button>
                  <br /><small><Fecha t={r.creado} />{r.nota ? ` · ${r.nota}` : ''}</small></li>)}</ul></>}
            </>}

            {pestana === 'Río' && <>
              <h2>Río Paraguay en {ciudad === 'Formosa' ? 'Puerto Formosa' : 'Puerto Pilcomayo (Clorinda)'}</h2>
              <div className="tarjetas">
                <div><small>Alerta</small><b>{num(COTA_ALERTA[ciudad])} m</b></div>
                <div><small>Evacuación</small><b>{num(COTA_EVAC[ciudad])} m</b></div>
                <div><small>Variación diaria</small><b>{delta == null ? '—' : `${delta > 0 ? '+' : ''}${num(delta)} m`}</b></div>
              </div>
              {widget}
              <Grafico obs={obs} prono={prono} lineas={MARCAS[ciudad].filter((m) => m.v < 11)} />
              {ultimo && <Marcas ciudad={ciudad} actual={ultimo.v} />}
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
                  <button className="principal" onClick={animar}><Icono n={animando ? 'pause-fill' : 'play-fill'} /> {animando ? 'Pausar' : 'Ver subida'}</button>
                  <button onClick={() => { setAnimando(false); setAltura(null) }}>Actual</button>
                  {maxProno && <button onClick={() => setAltura(+maxProno.toFixed(2))}>Máx. pronosticado {num(maxProno)}</button>}
                  <button onClick={() => setAltura(9.81)}>Pico 2016</button>
                  <button onClick={() => setAltura(RECORD_1983_FORMOSA)}>Récord 1983</button>
                  <button onClick={() => setAltura(11.7)}>11,70</button>
                  <button onClick={() => setAltura(12.2)}>12,20</button>
                  <button onClick={compartir}><Icono n="share" /> Compartir</button>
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
                <p className="nota">Porcentajes en un radio de 300 m del punto de referencia del barrio en OpenStreetMap o Wikimapia (no son límites oficiales).</p>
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
              {centros.length > 0 && <ul>{centros.map((c) => <li key={c.id}>
                <b>{c.nombre}</b> <span className={`chip ${c.estado}`}>{ESTADOS_CENTRO[c.estado]}</span>
                <br /><small>{[c.direccion, c.servicios].filter(Boolean).join(' · ')}{c.capacidad != null ? ` · ${c.alojados ?? '?'} de ${c.capacidad} lugares ocupados` : ''}</small>
                <br /><small>Actualizado <Fecha t={c.actualizado} /></small><br />
                {c.telefono && <a href={`tel:${c.telefono}`}>{c.telefono}</a>}
                {c.lat != null && c.lon != null && <> <a href={comoLlegar([c.lon, c.lat])} target="_blank" rel="noreferrer">Cómo llegar</a></>}
              </li>)}</ul>}
              {ciudad === 'Clorinda' ? <>
                <p><a href="tel:+543718688787"><b>Comando de Emergencia Clorinda: 3718 688787</b></a> (24 h)</p>
                <ul><li>EPEP N.º 410</li><li>EPEP N.º 397</li></ul>
                <p className="nota fuerte">Información de prensa y redes de diciembre de 2026, sin verificación con el organismo. Llamá antes de trasladarte.</p>
              </> : <p className="nota fuerte">{centros.length ? 'Listado parcial y sin confirmar.' : 'Todavía no tenemos un listado de centros en Formosa Capital.'} Consultá al 103 (Defensa Civil) o al 911 antes de trasladarte.</p>}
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
      {tarjeta && ultimo && <TarjetaRio cerrar={() => setTarjeta(false)} datos={{ ciudad, altura: ultimo.v, fecha: ultimo.t, fuente: ultimo.fuente,
        variacion: ref, horas: cambio?.horas ?? null, estacionado: quieto, curva }} />}
    </div>
  )
}
