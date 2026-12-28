import { useEffect, useState } from 'react'
import { CATEGORIAS, enviarReporte } from './backend'
import { fmtDia, fmtFecha, json, num, usePeriodico } from './data'

export const Icono = ({ n }: { n: string }) => <i className={`bi bi-${n}`} aria-hidden="true" />

// ---------- Cuenca ----------
const ESTACIONES = [
  { id: 55, nombre: 'Puerto Pilcomayo (Clorinda)', lugar: 'Aguas arriba de Formosa', ev: 6 },
  { id: 57, nombre: 'Puerto Formosa', lugar: 'Formosa Capital', ev: 8.3 },
  { id: 58, nombre: 'Puerto Bermejo', lugar: 'Aguas abajo', ev: 7 },
  { id: 59, nombre: 'Isla del Cerrito', lugar: 'Aguas abajo, confluencia con el Paraná', ev: null },
]

async function cargarCuenca() {
  const dia = (d: number) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10)
  const alturas = await Promise.all(ESTACIONES.map(async (e) => {
    const obs = await json<{ timestart: string; valor: number }[]>(
      `https://alerta.ina.gob.ar/a5/obs/puntual/series/${e.id}/observaciones?timestart=${dia(-10)}&timeend=${dia(2)}`).catch(() => [])
    obs.sort((a, b) => a.timestart.localeCompare(b.timestart))
    return { ...e, ultimo: obs.at(-1), previo: obs.at(-2) }
  }))
  const lluvia = await json<{ daily: { time: string[]; precipitation_sum: number[] } }[]>(
    'https://api.open-meteo.com/v1/forecast?latitude=-25.28,-23.41,-22.03&longitude=-57.63,-57.43,-57.9' +
    '&daily=precipitation_sum&forecast_days=7&timezone=America%2FArgentina%2FCordoba').catch(() => null)
  if (alturas.every((a) => !a.ultimo)) throw new Error('sin datos')
  return { alturas, lluvia }
}

export function Cuenca() {
  const { data, error } = usePeriodico('cuenca', cargarCuenca, 30)
  return <>
    <h2><Icono n="water" /> La cuenca del río Paraguay</h2>
    <p className="nota">De arriba hacia abajo en el sentido de la corriente. Un dato por día (INA).</p>
    {!data ? <p>{error ? 'No se pudo consultar la cuenca.' : 'Consultando…'}</p> : <>
      <ul className="cuenca">{data.alturas.map((a) => {
        const d = a.ultimo && a.previo ? a.ultimo.valor - a.previo.valor : null
        return <li key={a.id} className={a.ev && a.ultimo && a.ultimo.valor >= a.ev ? 'evac' : ''}>
          <span><b>{a.nombre}</b><small>{a.lugar}{a.ev ? ` · evacuación ${num(a.ev)} m` : ''}</small></span>
          <span className="valor">{a.ultimo ? <><b>{num(a.ultimo.valor)} m</b>
            <small>{d != null && <Icono n={d > 0.005 ? 'arrow-up' : d < -0.005 ? 'arrow-down' : 'dash'} />}{d != null && ` ${num(Math.abs(d))}`} · {fmtDia(a.ultimo.timestart)}</small></>
            : <small>sin dato</small>}</span>
        </li>
      })}</ul>
      {data.lluvia && <>
        <h3><Icono n="cloud-rain-heavy" /> Lluvia prevista aguas arriba (7 días)</h3>
        <table><tbody>{['Asunción', 'Concepción', 'Vallemí'].map((n, i) =>
          <tr key={n}><td>{n}</td><td><b>{num(data.lluvia![i].daily.precipitation_sum.reduce((a, b) => a + b, 0), 0)} mm</b></td></tr>)}</tbody></table>
        <p className="nota">Modelo Open-Meteo. La lluvia aguas arriba tarda en reflejarse en el río y no reemplaza al pronóstico hidrológico.</p>
      </>}
    </>}
  </>
}

// ---------- Guía ----------
const GUIA = [
  ['Ahora, si vivís en zona baja', 'backpack', [
    'Prepará un bolso con documentos, remedios, cargador, linterna y abrigo.',
    'Guardá papeles importantes en bolsas cerradas y subí lo de valor.',
    'Acordá con tu familia un punto de encuentro.',
    'Planificá cómo sacar a personas mayores, con discapacidad y mascotas.']],
  ['Si el agua está entrando', 'exclamation-triangle', [
    'Llamá al 103 (Defensa Civil) o al 911.',
    'Cortá la electricidad y el gas si podés hacerlo sin pisar agua.',
    'No camines ni manejes por calles con agua: puede haber corriente, pozos o cables.',
    'No esperes a último momento para salir.']],
  ['Mientras dure la crecida', 'droplet', [
    'Tomá solo agua potable, envasada o hervida.',
    'Cuidado con víboras, alacranes y arañas que buscan lugares secos.',
    'Ante fiebre, diarrea o heridas en contacto con el agua, consultá a un centro de salud.',
    'Informate por fuentes oficiales y no difundas rumores.']],
  ['Al volver a casa', 'house-check', [
    'Volvé solo cuando las autoridades lo indiquen.',
    'No conectes la electricidad hasta revisar la instalación.',
    'Limpiá con lavandina y descartá alimentos que tocaron el agua.']],
] as const

export function Guia() {
  return <>
    <h2><Icono n="life-preserver" /> Qué hacer</h2>
    <p className="nota">Recomendaciones generales. Seguí siempre las indicaciones de Defensa Civil.</p>
    {GUIA.map(([titulo, icono, items], i) => <details key={titulo} open={i < 2}>
      <summary><Icono n={icono} /> {titulo}</summary>
      <ol>{items.map((t) => <li key={t}>{t}</li>)}</ol>
    </details>)}
  </>
}

// ---------- Reportar ----------
type PropsReporte = { punto: [number, number] | null; ubicar: () => void; disponible: boolean | null }

export function Reportar({ punto, ubicar, disponible }: PropsReporte) {
  const [categoria, setCategoria] = useState('')
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState<{ ok: boolean; msg: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  useEffect(() => setEstado(null), [punto, categoria])

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!punto || !categoria) return
    setEnviando(true)
    try {
      await enviarReporte(categoria, texto, punto)
      setEstado({ ok: true, msg: 'Reporte enviado. Se publicará en el mapa cuando lo verifiquen.' })
      setTexto('')
    } catch (err) {
      setEstado({ ok: false, msg: err instanceof TypeError ? 'No hay conexión. Probá de nuevo.' : (err as Error).message })
    } finally { setEnviando(false) }
  }

  return <>
    <h2><Icono n="megaphone" /> Reportar lo que ves</h2>
    <p className="nota fuerte"><b>Esto no es un pedido de auxilio.</b> Si hay personas en peligro, llamá al <a href="tel:911">911</a> o al <a href="tel:103">103</a>.</p>
    {disponible === false ? <p>Los reportes ciudadanos todavía no están habilitados.</p> : <form onSubmit={enviar}>
      <fieldset className="categorias"><legend>1. ¿Qué pasa?</legend>
        {Object.entries(CATEGORIAS).map(([k, v]) => <label key={k} className={categoria === k ? 'activa' : ''}>
          <input type="radio" name="categoria" value={k} checked={categoria === k} onChange={() => setCategoria(k)} />{v}</label>)}
      </fieldset>
      <p><b>2. ¿Dónde?</b> {punto ? `Marcado (${punto[1].toFixed(4)}, ${punto[0].toFixed(4)})` : 'Tocá el mapa o usá tu ubicación.'}</p>
      <button type="button" className="ancho" onClick={ubicar}><Icono n="crosshair" /> Usar mi ubicación</button>
      <label><b>3. Detalle (opcional)</b>
        <textarea maxLength={500} rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="No escribas nombres, teléfonos ni datos personales." /></label>
      <button className="principal ancho" disabled={!punto || !categoria || enviando}><Icono n="send" /> {enviando ? 'Enviando…' : 'Enviar reporte'}</button>
      {estado && <p className={estado.ok ? 'ok' : 'nota fuerte'} role="status">{estado.msg}</p>}
      <p className="nota">La descripción solo la ven los moderadores. En el mapa se publica la ubicación aproximada.</p>
    </form>}
  </>
}

// ---------- Instalar ----------
// Un sitio no puede crear favoritos por su cuenta: se ofrece instalarlo en la pantalla de inicio.
type EventoInstalar = Event & { prompt: () => Promise<void> }
let pendiente: EventoInstalar | null = null

// Se recuerda que está instalada: al abrirla desde el ícono, al instalarla o si el navegador lo informa (Android).
const abiertaComoApp = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const recordar = (si: boolean) => {
  try { si ? localStorage.setItem('instalada', '1') : localStorage.removeItem('instalada') } catch { /* sin almacenamiento */ }
  dispatchEvent(new Event('instalada'))
}
const instalada = () => { try { return abiertaComoApp() || localStorage.getItem('instalada') === '1' } catch { return abiertaComoApp() } }
if (abiertaComoApp()) recordar(true)
addEventListener('appinstalled', () => recordar(true))
// El navegador solo ofrece instalar cuando no está instalada (por ejemplo, si la borraron)
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pendiente = e as EventoInstalar; recordar(false) })
;(navigator as { getInstalledRelatedApps?: () => Promise<unknown[]> }).getInstalledRelatedApps?.()
  .then((apps) => { if (apps.length) recordar(true) }).catch(() => {})
const pasos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  ? 'En Safari tocá el botón Compartir y elegí «Agregar a inicio».'
  : 'Tocá el menú ⋮ del navegador y elegí «Agregar a la pantalla principal» o «Instalar app».'

function useInstalar() {
  const [ayuda, setAyuda] = useState('')
  const [yaInstalada, setYaInstalada] = useState(instalada)
  useEffect(() => {
    const revisar = () => setYaInstalada(instalada())
    revisar()
    addEventListener('instalada', revisar)
    return () => removeEventListener('instalada', revisar)
  }, [])
  const instalar = () => {
    if (!pendiente) return setAyuda(ayuda ? '' : `${pasos()} Si abriste el enlace desde otra app, primero abrilo en el navegador.`)
    pendiente.prompt()
    pendiente = null // el navegador permite usar cada invitación una sola vez
  }
  return { ayuda, instalar, yaInstalada }
}

export function Instalar() {
  const { ayuda, instalar, yaInstalada } = useInstalar()
  if (yaInstalada) return null
  return <>
    <button className="ancho" onClick={instalar}><Icono n="phone" /> Guardar en el celular</button>
    {ayuda && <p className="nota">{ayuda}</p>}
  </>
}

/** Franja sobre el mapa, solo en celular. Una vez cerrada no vuelve a aparecer. */
export function InvitarInstalar() {
  const { ayuda, instalar, yaInstalada } = useInstalar()
  const [cerrada, setCerrada] = useState(() => { try { return localStorage.getItem('sin-invitacion') === '1' } catch { return false } })
  if (cerrada || yaInstalada) return null
  const cerrar = () => { setCerrada(true); try { localStorage.setItem('sin-invitacion', '1') } catch { /* sin almacenamiento */ } }
  return <div className="invitar">
    <button className="principal" onClick={instalar}><Icono n="phone" /> Guardá AlertaFormosa en tu celular</button>
    <button className="cerrar" onClick={cerrar} aria-label="Cerrar aviso"><Icono n="x-lg" /></button>
    {ayuda && <p role="status">{ayuda}</p>}
  </div>
}

export const Fecha = ({ t }: { t: string }) => <time dateTime={t}>{fmtFecha(t)}</time>
