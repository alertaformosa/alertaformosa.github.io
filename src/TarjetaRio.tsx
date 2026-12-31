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
  /** Alturas de los últimos días, para la curva */
  curva: number[]
}

const W = 1080, H = 1920
const FUENTE = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const TINTA = '#173e45', SUAVE = '#5b6d70', VERDE = '#1d5958'

// Mismos colores que la tarjeta de altura de la pantalla principal
const NIVELES = {
  evac: { texto: 'Sobre cota de evacuación', desde: '#5c0f18', hasta: '#c8333a' },
  alerta: { texto: 'En alerta', desde: '#5a3700', hasta: '#a86b00' },
  normal: { texto: 'Bajo cota de alerta', desde: '#0b2a31', hasta: '#1d5958' },
}

function dibujar(d: DatosTarjeta): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const c = canvas.getContext('2d')!
  const nivel = NIVELES[d.altura >= COTA_EVAC[d.ciudad] ? 'evac' : d.altura >= COTA_ALERTA[d.ciudad] ? 'alerta' : 'normal']

  const caja = (x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) => {
    c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill()
  }
  const tarjeta = (x: number, y: number, w: number, h: number, color: string | CanvasGradient = '#fff') => {
    c.save()
    c.shadowColor = 'rgba(16,42,46,.12)'; c.shadowBlur = 34; c.shadowOffsetY = 8
    caja(x, y, w, h, 34, color)
    c.restore()
  }
  const diagonal = (x: number, y: number, w: number, h: number, desde: string, hasta: string) => {
    const g = c.createLinearGradient(x, y, x + w, y + h)
    g.addColorStop(0, desde); g.addColorStop(1, hasta)
    return g
  }
  // Escribe achicando la letra si el texto no entra en el ancho disponible
  const escribir = (t: string, x: number, y: number, px: number, peso = 700, color = TINTA, alinear: CanvasTextAlign = 'left', max = 960) => {
    c.fillStyle = color; c.textAlign = alinear; c.textBaseline = 'middle'
    do { c.font = `${peso} ${px}px ${FUENTE}` } while (c.measureText(t).width > max && --px > 10)
    c.fillText(t, x, y)
  }

  c.fillStyle = '#f4f6f7'; c.fillRect(0, 0, W, H)

  // Marca
  tarjeta(60, 80, 108, 108, diagonal(60, 80, 108, 108, VERDE, TINTA))
  c.strokeStyle = '#fff'; c.lineWidth = 7; c.lineCap = 'round'
  for (const y of [114, 134, 154]) {
    c.beginPath(); c.moveTo(86, y)
    for (let i = 0; i <= 56; i += 4) c.lineTo(86 + i, y + Math.sin((i / 56) * Math.PI * 4) * 5)
    c.stroke()
  }
  escribir('AlertaFormosa', 196, 116, 58, 800)
  escribir('Río, terreno y emergencias', 196, 166, 31, 500, SUAVE)

  escribir(`Río Paraguay en ${d.ciudad}`, 60, 260, 62, 800)
  escribir(`Puerto ${d.ciudad === 'Formosa' ? 'Formosa' : 'Pilcomayo'} · ${fmtFecha(d.fecha).replace(',', ' a las')} h`, 60, 322, 34, 500, SUAVE)

  // Altura actual, con la curva de los últimos días al pie
  tarjeta(60, 370, 960, 450, diagonal(60, 370, 960, 450, nivel.desde, nivel.hasta))
  if (d.curva.length > 2) {
    const min = Math.min(...d.curva), rango = Math.max(...d.curva) - min || 1
    const puntos = d.curva.map((v, i) => [60 + (i / (d.curva.length - 1)) * 960, 804 - ((v - min) / rango) * 40])
    const trazo = () => puntos.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
    c.save()
    c.beginPath(); c.roundRect(60, 370, 960, 450, 34); c.clip()
    c.beginPath(); trazo(); c.lineTo(1020, 820); c.lineTo(60, 820); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill()
    c.beginPath(); trazo(); c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke()
    c.restore()
  }
  escribir('Altura actual', 110, 430, 36, 600, 'rgba(255,255,255,.85)')
  const numero = num(d.altura)
  escribir(numero, 100, 560, 230, 800, '#fff', 'left', 760)
  const anchoNumero = c.measureText(numero).width
  escribir('m', 100 + anchoNumero + 22, 596, 100, 700, 'rgba(255,255,255,.8)')
  c.font = `700 36px ${FUENTE}`
  caja(108, 682, c.measureText(nivel.texto).width + 56, 68, 34, 'rgba(255,255,255,.2)')
  escribir(nivel.texto, 136, 718, 36, 700, '#fff')

  // Indicadores
  const cm = d.variacion == null ? null : Math.round(d.variacion * 100)
  const tendencia = d.estacionado ? '► Estacionado' : cm == null ? '—' : cm > 0 ? '▲ Creciendo' : cm < 0 ? '▼ Bajando' : '► Estable'
  // Mismos colores que la tarjeta de tendencia de la pantalla principal
  const tono = d.estacionado ? '#8a5a00' : cm == null ? TINTA : cm > 0 ? '#b3262d' : cm < 0 ? '#1d7a55' : '#1f659c'
  const indicadores = [
    { titulo: 'Tendencia', color: '', tono, valor: tendencia, detalle: cm ? `${cm > 0 ? '+' : ''}${cm} cm${d.horas ? ` en ${d.horas} h` : ''}` : '' },
    ...MARCAS[d.ciudad].filter((m) => m.nombre === 'Evacuación' || m.nombre.includes('1983')).reverse().map((m) => {
      const dif = Math.round((d.altura - m.v) * 100)
      return { titulo: m.nombre.split(' (')[0], color: m.color, tono: TINTA, valor: `${num(m.v)} m`,
        detalle: dif > 0 ? `${m.nombre === 'Evacuación' ? 'superada' : 'superado'} por ${dif} cm` : `faltan ${-dif} cm` }
    }),
  ]
  indicadores.forEach((k, i) => {
    const x = 60 + i * 328
    tarjeta(x, 846, 304, 196)
    if (k.color) { c.fillStyle = k.color; c.beginPath(); c.arc(x + 36, 892, 9, 0, Math.PI * 2); c.fill() }
    escribir(k.titulo, x + (k.color ? 56 : 28), 894, 29, 600, SUAVE, 'left', 220)
    escribir(k.valor, x + 28, 954, 48, 800, k.tono, 'left', 252)
    escribir(k.detalle, x + 28, 1008, 27, 500, SUAVE, 'left', 252)
  })

  // Regla del hidrómetro: el agua llega hasta la altura medida
  tarjeta(60, 1068, 960, 570)
  escribir('Marcas del río', 96, 1120, 36, 700)
  const marcas = MARCAS[d.ciudad].filter((m) => m.nombre !== 'Coronamiento de la defensa')
  const valores = [...marcas.map((m) => m.v), d.altura]
  const min = Math.min(...valores) - 1.2, max = Math.max(...valores) + 0.5
  const x = 92, y = 1162, w = 896, h = 444
  const alto = (m: number) => y + h - ((m - min) / (max - min)) * h
  c.save()
  c.beginPath(); c.roundRect(x, y, w, h, 24); c.clip()
  c.fillStyle = '#eef3f4'; c.fillRect(x, y, w, h)
  const sup = alto(d.altura)
  c.fillStyle = diagonal(x, sup, 0, y + h - sup, '#9fd4ef', '#4a9fcf')
  c.beginPath(); c.moveTo(x, sup)
  for (let i = 0; i <= w; i += 8) c.lineTo(x + i, sup + Math.sin((i / w) * Math.PI * 7) * 8)
  c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.fill()
  c.restore()

  // Las etiquetas se separan cuando dos marcas quedan muy juntas
  let anterior = -Infinity
  for (const m of [...marcas].sort((a, b) => b.v - a.v)) {
    const linea = alto(m.v)
    const etiqueta = Math.max(linea, anterior + 58)
    anterior = etiqueta
    c.strokeStyle = m.color; c.lineWidth = 5; c.setLineDash([18, 12])
    c.beginPath(); c.moveTo(x + 16, linea); c.lineTo(x + w - 16, linea); c.stroke()
    c.setLineDash([])
    const texto = `${m.nombre.split(' (')[0]} ${num(m.v)} m`
    c.font = `700 30px ${FUENTE}`
    tarjeta(x + 24, etiqueta - 26, c.measureText(texto).width + 62, 52)
    c.fillStyle = m.color; c.beginPath(); c.arc(x + 48, etiqueta, 9, 0, Math.PI * 2); c.fill()
    escribir(texto, x + 68, etiqueta + 2, 30, 700)
  }

  escribir(`Fuente: ${d.fuente}`, W / 2, 1686, 31, 500, SUAVE, 'center')
  tarjeta(60, 1724, 960, 100, VERDE)
  escribir('alertaformosa.com.ar', W / 2, 1776, 50, 800, '#fff', 'center')
  escribir('Herramienta ciudadana, no oficial · Emergencias 911 · Defensa Civil 103', W / 2, 1866, 28, 500, SUAVE, 'center')
  return canvas
}

export default function TarjetaRio({ datos, cerrar }: { datos: DatosTarjeta; cerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  // La imagen se prepara al abrir: el menú de compartir exige que no haya esperas después del toque
  const [imagen, setImagen] = useState<{ archivo: File; url: string } | null>(null)
  const { ciudad, altura, fecha, fuente, variacion, horas, estacionado } = datos
  const serie = datos.curva.join()

  useEffect(() => { dialogo.current?.showModal() }, [])
  useEffect(() => {
    let url = '', vivo = true
    // El lienzo no espera a la fuente: se carga antes de dibujar (si falla, se usa la del sistema)
    Promise.all([500, 600, 700, 800].map((p) => document.fonts.load(`${p} 40px "Inter Variable"`))).catch(() => {}).then(() => {
      if (!vivo) return
      dibujar({ ciudad, altura, fecha, fuente, variacion, horas, estacionado, curva: serie.split(',').map(Number) }).toBlob((blob) => {
        if (!blob || !vivo) return
        url = URL.createObjectURL(blob)
        setImagen({ archivo: new File([blob], `rio-${ciudad.toLowerCase()}-${fecha.slice(0, 10)}.png`, { type: 'image/png' }), url })
      }, 'image/png')
    })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [ciudad, altura, fecha, fuente, variacion, horas, estacionado, serie])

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
