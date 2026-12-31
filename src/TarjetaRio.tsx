// Imagen vertical (1080 × 1920) con la última altura medida, para estados de WhatsApp e historias de Instagram.
import { useEffect, useRef, useState } from 'react'
import { fmtFecha, num, type Ciudad } from './data'
import { MARCAS } from './Marcas'
import { Icono } from './paneles'
import { COTA_ALERTA, COTA_EVAC } from './sim'

export type DatosTarjeta = {
  ciudad: Ciudad
  altura: number
  fecha: string
  fuente: string
  /** Variación en metros contra la lectura anterior; null si no se conoce */
  variacion: number | null
  /** Horas que abarca la variación; null si es entre los dos últimos registros diarios */
  horas: number | null
  /** Sin cambios en las últimas 6 h */
  estacionado: boolean
}

const W = 1080, H = 1920
const FUENTE = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

const NIVELES = {
  evac: { texto: 'SOBRE COTA DE EVACUACIÓN', fondo: '#5c0f18', pastilla: '#e5343f', tinta: '#fff' },
  alerta: { texto: 'NIVEL DE ALERTA', fondo: '#5a3700', pastilla: '#ffb020', tinta: '#2b1a00' },
  normal: { texto: 'BAJO LA COTA DE ALERTA', fondo: '#0d4a3a', pastilla: '#3ecf8e', tinta: '#04281b' },
}

function dibujar(d: DatosTarjeta): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const c = canvas.getContext('2d')!
  const nivel = NIVELES[d.altura >= COTA_EVAC[d.ciudad] ? 'evac' : d.altura >= COTA_ALERTA[d.ciudad] ? 'alerta' : 'normal']

  const caja = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill()
  }
  // Escribe achicando la letra si el texto no entra en el ancho disponible
  const escribir = (t: string, x: number, y: number, px: number, peso = 700, color = '#fff', alinear: CanvasTextAlign = 'center', max = 960) => {
    c.fillStyle = color; c.textAlign = alinear; c.textBaseline = 'middle'
    do { c.font = `${peso} ${px}px ${FUENTE}` } while (c.measureText(t).width > max && --px > 10)
    c.fillText(t, x, y)
  }

  const fondo = c.createLinearGradient(0, 0, 0, H)
  fondo.addColorStop(0, '#0b2a31'); fondo.addColorStop(0.55, nivel.fondo); fondo.addColorStop(1, '#0b2a31')
  c.fillStyle = fondo; c.fillRect(0, 0, W, H)

  escribir('AlertaFormosa', W / 2, 170, 76, 900)
  escribir(`RÍO PARAGUAY · PUERTO ${d.ciudad === 'Formosa' ? 'FORMOSA' : 'PILCOMAYO (CLORINDA)'}`, W / 2, 252, 36, 700, '#b7e4d9')

  c.font = `900 46px ${FUENTE}`
  const ancho = Math.min(c.measureText(nivel.texto).width + 90, 980)
  caja((W - ancho) / 2, 312, ancho, 96, 48, nivel.pastilla)
  escribir(nivel.texto, W / 2, 362, 46, 900, nivel.tinta, 'center', ancho - 60)

  const numero = num(d.altura)
  c.font = `900 320px ${FUENTE}`
  const anchoNumero = c.measureText(numero).width
  c.font = `800 110px ${FUENTE}`
  const izquierda = (W - anchoNumero - 20 - c.measureText('m').width) / 2
  escribir(numero, izquierda, 590, 320, 900, '#fff', 'left', W)
  escribir('m', izquierda + anchoNumero + 20, 670, 110, 800, '#b7e4d9', 'left')

  const v = d.variacion
  if (v != null || d.estacionado) {
    const cm = Math.round((v ?? 0) * 100)
    const tendencia = d.estacionado ? '► ESTACIONADO' : cm > 0 ? '▲ CRECIENDO' : cm < 0 ? '▼ BAJANDO' : '► ESTABLE'
    const detalle = cm === 0 ? '' : `  ${cm > 0 ? '+' : ''}${cm} cm${d.horas ? ` en ${d.horas} h` : ''}`
    caja(140, 780, W - 280, 100, 24, 'rgba(255,255,255,.14)')
    escribir(tendencia + detalle, W / 2, 832, 48, 800, '#fff', 'center', W - 340)
  }

  // Regla del hidrómetro: el agua llega hasta la altura medida
  const marcas = MARCAS[d.ciudad].filter((m) => m.nombre !== 'Coronamiento de la defensa')
  const valores = [...marcas.map((m) => m.v), d.altura]
  const min = Math.min(...valores) - 1.2, max = Math.max(...valores) + 0.5
  const x = 80, y = 930, w = W - 160, h = 620
  const alto = (m: number) => y + h - ((m - min) / (max - min)) * h
  c.save()
  c.beginPath(); c.roundRect(x, y, w, h, 40); c.clip()
  c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(x, y, w, h)
  const sup = alto(d.altura)
  const agua = c.createLinearGradient(0, sup, 0, y + h)
  agua.addColorStop(0, '#35a7e0'); agua.addColorStop(1, '#0c4a7a')
  c.fillStyle = agua
  c.beginPath(); c.moveTo(x, sup)
  for (let i = 0; i <= w; i += 8) c.lineTo(x + i, sup + Math.sin((i / w) * Math.PI * 7) * 10)
  c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.fill()
  c.restore()

  // Las etiquetas se separan cuando dos marcas quedan muy juntas
  let anterior = -Infinity
  for (const m of [...marcas].sort((a, b) => b.v - a.v)) {
    const linea = alto(m.v)
    const etiqueta = Math.max(linea, anterior + 62)
    anterior = etiqueta
    c.strokeStyle = m.color; c.lineWidth = 8; c.setLineDash([22, 14])
    c.beginPath(); c.moveTo(x + 20, linea); c.lineTo(x + w - 20, linea); c.stroke()
    c.setLineDash([])
    const texto = `${m.nombre.split(' (')[0]} ${num(m.v)} m`
    c.font = `800 34px ${FUENTE}`
    caja(x + 30, etiqueta - 28, c.measureText(texto).width + 40, 56, 14, m.color)
    escribir(texto, x + 50, etiqueta + 2, 34, 800, '#fff', 'left')
  }

  escribir(`Medido el ${fmtFecha(d.fecha).replace(',', ' a las')} h`, W / 2, 1610, 48, 800)
  escribir(`Fuente: ${d.fuente}`, W / 2, 1668, 32, 600, '#cfe3e1')
  caja(160, 1712, W - 320, 92, 46, '#fff')
  escribir('alertaformosa.com.ar', W / 2, 1760, 50, 900, '#173e45', 'center', W - 380)
  escribir('Herramienta ciudadana, no oficial · Emergencias 911 · Defensa Civil 103', W / 2, 1850, 28, 600, '#cfe3e1')
  return canvas
}

export default function TarjetaRio({ datos, cerrar }: { datos: DatosTarjeta; cerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  // La imagen se prepara al abrir: el menú de compartir exige que no haya esperas después del toque
  const [imagen, setImagen] = useState<{ archivo: File; url: string } | null>(null)
  const { ciudad, altura, fecha, fuente, variacion, horas, estacionado } = datos

  useEffect(() => { dialogo.current?.showModal() }, [])
  useEffect(() => {
    let url = '', vivo = true
    dibujar({ ciudad, altura, fecha, fuente, variacion, horas, estacionado }).toBlob((blob) => {
      if (!blob || !vivo) return
      url = URL.createObjectURL(blob)
      setImagen({ archivo: new File([blob], `rio-${ciudad.toLowerCase()}-${fecha.slice(0, 10)}.png`, { type: 'image/png' }), url })
    }, 'image/png')
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [ciudad, altura, fecha, fuente, variacion, horas, estacionado])

  const puede = !!imagen && !!navigator.canShare?.({ files: [imagen.archivo] })
  // Solo la imagen: si se agrega texto o enlace, algunas apps descartan el archivo
  const compartir = () => navigator.share({ files: [imagen!.archivo] }).catch(() => { /* el usuario canceló */ })

  return <dialog ref={dialogo} className="tarjeta-rio" onClose={cerrar} onClick={(e) => e.target === dialogo.current && cerrar()} aria-label="Compartir la altura del río">
    <div>
      <button className="cerrar" onClick={cerrar} aria-label="Cerrar"><Icono n="x-lg" /></button>
      {imagen ? <img src={imagen.url} alt={`Río Paraguay en ${ciudad}: ${num(altura)} m, medido el ${fmtFecha(fecha)}`} /> : <p>Preparando imagen…</p>}
      {puede && <button className="boton-estados ancho" onClick={compartir}><Icono n="whatsapp" /> <Icono n="instagram" /> Compartir</button>}
      {imagen && <a className="boton ancho" href={imagen.url} download={imagen.archivo.name}><Icono n="download" /> Descargar imagen</a>}
      <p className="nota">{puede ? 'Elegí WhatsApp y «Mi estado», o Instagram e «Historia». Si no aparece, descargá la imagen y subila desde la app.' : 'Descargá la imagen y subila a tu estado de WhatsApp o historia de Instagram.'}</p>
    </div>
  </dialog>
}
