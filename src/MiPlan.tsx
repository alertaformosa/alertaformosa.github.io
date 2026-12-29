// Plan familiar de evacuación. Todo queda en el teléfono (localStorage): no se envía a ningún servidor.
import { useEffect, useState } from 'react'
import { Icono } from './paneles'

const MOCHILA = [
  'DNI de toda la familia y papeles importantes, en una bolsa estanca',
  'Remedios para varios días, recetas y anteojos',
  'Agua potable y alimentos que no necesiten heladera ni cocción',
  'Celular, cargador y batería externa',
  'Linterna, radio a pilas y pilas de repuesto',
  'Muda de ropa, abrigo, calzado cerrado y manta',
  'Elementos de higiene y repelente',
  'Pañales, leche y lo que necesiten los chicos',
  'Comida, correa y libreta sanitaria de las mascotas',
  'Algo de dinero en efectivo y llaves',
]

type Plan = { listos: string[]; encuentro: string; contacto1: string; contacto2: string; ayuda: string }
const VACIO: Plan = { listos: [], encuentro: '', contacto1: '', contacto2: '', ayuda: '' }
const CAMPOS = [
  ['encuentro', 'Punto de encuentro si nos separamos', 'Ej.: casa de la abuela, en zona alta'],
  ['contacto1', 'Primer contacto (nombre y teléfono)', 'Alguien que viva lejos de la zona'],
  ['contacto2', 'Segundo contacto', ''],
  ['ayuda', 'Quién necesita ayuda para salir', 'Personas mayores, bebés, movilidad reducida, mascotas'],
] as const

const whatsapp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`

export default function MiPlan() {
  const [plan, setPlan] = useState<Plan>(() => {
    try { return { ...VACIO, ...JSON.parse(localStorage.getItem('miplan') ?? '{}') } } catch { return VACIO }
  })
  const [guardado, setGuardado] = useState(true)
  useEffect(() => {
    try { localStorage.setItem('miplan', JSON.stringify(plan)); setGuardado(true) } catch { setGuardado(false) }
  }, [plan])
  const [ubicacion, setUbicacion] = useState('')
  const [estado, setEstado] = useState('')

  const ubicar = () => {
    setEstado('Buscando tu ubicación…')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setUbicacion(`https://maps.google.com/?q=${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`)
      setEstado('Ubicación agregada a «Estoy a salvo» y al plan que compartas.')
    }, () => setEstado('No pudimos obtener tu ubicación. Podés enviar el mensaje igual.'), { enableHighAccuracy: true, timeout: 15000 })
  }
  const aSalvo = `Estoy a salvo.${ubicacion ? ` Estoy acá: ${ubicacion}` : ''}`
  const marcar = (item: string) => setPlan((p) => ({ ...p, listos: p.listos.includes(item) ? p.listos.filter((x) => x !== item) : [...p.listos, item] }))
  const enMochila = MOCHILA.filter((m) => plan.listos.includes(m))
  const listos = enMochila.length
  const resumen = ['Nuestro plan de evacuación:',
    ...CAMPOS.filter(([k]) => plan[k]).map(([k, t]) => `• ${t}: ${plan[k]}`),
    ...(listos ? ['', `Mochila de emergencia (${listos} de ${MOCHILA.length} listos):`, ...enMochila.map((m) => `✅ ${m}`)] : []),
    ...(ubicacion ? ['', `Mi ubicación: ${ubicacion}`] : [])].join('\n')

  return <>
    <h2><Icono n="backpack2" /> Mi plan de evacuación</h2>
    <p className="nota">{guardado ? 'Se guarda solo en este teléfono. No lo vemos ni lo enviamos a ningún lado.' : 'Este navegador no permite guardar: anotá tu plan en otro lugar.'}</p>

    <h3>Avisar que estoy a salvo</h3>
    <a className="boton principal ancho grande" href={whatsapp(aSalvo)} target="_blank" rel="noreferrer"><Icono n="whatsapp" /> Estoy a salvo</a>
    <a className="boton ancho" href={`sms:?body=${encodeURIComponent(aSalvo)}`}><Icono n="chat-dots" /> Enviar por SMS</a>
    <button className="ancho" onClick={ubicar}><Icono n="geo-alt" /> {ubicacion ? 'Actualizar mi ubicación' : 'Agregar mi ubicación'}</button>
    {estado && <p className="nota" role="status">{estado}</p>}
    <p className="nota">Un mensaje escrito ocupa menos la red que una llamada. <b>No es un pedido de auxilio:</b> si hay peligro, llamá al <a href="tel:911">911</a>.</p>

    <h3>Mochila de emergencia ({listos} de {MOCHILA.length})</h3>
    <progress max={MOCHILA.length} value={listos} aria-label="Avance de la mochila" />
    {MOCHILA.map((m) => <label key={m} className="capa"><input type="checkbox" checked={plan.listos.includes(m)} onChange={() => marcar(m)} /> {m}</label>)}

    <h3>Plan familiar</h3>
    <form onSubmit={(e) => e.preventDefault()}>
      {CAMPOS.map(([k, titulo, ejemplo]) => <label key={k}><b>{titulo}</b>
        <textarea rows={2} maxLength={200} value={plan[k]} placeholder={ejemplo} onChange={(e) => setPlan({ ...plan, [k]: e.target.value })} /></label>)}
    </form>
    <a className="boton ancho" href={whatsapp(resumen)} target="_blank" rel="noreferrer"><Icono n="share" /> Compartir el plan con mi familia</a>
    <button className="ancho" onClick={() => confirm('¿Borrar tu plan de este teléfono?') && setPlan(VACIO)}>Borrar mis datos</button>
  </>
}
