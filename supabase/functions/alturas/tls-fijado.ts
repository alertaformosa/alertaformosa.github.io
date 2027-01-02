// Lectura HTTPS que acepta un único certificado conocido, aunque esté vencido.
// Supabase no permite saltear esa verificación, así que se hace aquí el saludo TLS 1.2 con WebCrypto.
// La autenticidad se mantiene: el certificado debe coincidir con la huella fijada y el servidor debe
// demostrar que tiene su clave privada. Solo admite ECDHE-RSA con AES-GCM.

export type Conexion = { read(b: Uint8Array): Promise<number | null>; write(b: Uint8Array): Promise<number> }

type Bytes = Uint8Array<ArrayBuffer>
const texto = (s: string): Bytes => new Uint8Array(new TextEncoder().encode(s))
const unir = (...p: ArrayLike<number>[]): Bytes => {
  const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0))
  let i = 0
  for (const x of p) { r.set(x, i); i += x.length }
  return r
}
const u16 = (n: number) => [n >> 8, n & 255]
const num = (b: Bytes, i: number, largo: number) => b.subarray(i, i + largo).reduce((n, x) => n * 256 + x, 0)
const vec = (largo: number, d: ArrayLike<number>) => unir(largo === 3 ? [d.length >> 16, (d.length >> 8) & 255, d.length & 255] : largo === 2 ? u16(d.length) : [d.length], d)
const hex = (b: Bytes) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

/** Devuelve la clave pública (SubjectPublicKeyInfo) de un certificado DER. */
function clavePublica(der: Bytes): Bytes {
  const nodo = (i: number) => {
    let largo = der[i + 1], inicio = i + 2
    if (largo & 128) { const n = largo & 127; largo = num(der, inicio, n); inicio += n }
    return { inicio, fin: inicio + largo }
  }
  let i = nodo(nodo(0).inicio).inicio // Certificate > tbsCertificate > primer campo
  if (der[i] === 0xa0) i = nodo(i).fin // versión
  for (let k = 0; k < 5; k++) i = nodo(i).fin // serie, algoritmo, emisor, validez, titular
  return der.slice(i, nodo(i).fin)
}

async function prf(hash: string, secreto: Bytes, etiqueta: string, semilla: Bytes, largo: number) {
  const clave = await crypto.subtle.importKey('raw', secreto, { name: 'HMAC', hash }, false, ['sign'])
  const hmac = async (d: Bytes) => new Uint8Array(await crypto.subtle.sign('HMAC', clave, d))
  const base = unir(texto(etiqueta), semilla)
  let a = base, salida: Bytes = new Uint8Array(0)
  while (salida.length < largo) {
    a = await hmac(a)
    salida = unir(salida, await hmac(unir(a, base)))
  }
  return salida.slice(0, largo)
}

const FIRMAS: Record<number, [string, string, number]> = {
  0x0401: ['RSASSA-PKCS1-v1_5', 'SHA-256', 0], 0x0501: ['RSASSA-PKCS1-v1_5', 'SHA-384', 0], 0x0601: ['RSASSA-PKCS1-v1_5', 'SHA-512', 0],
  0x0804: ['RSA-PSS', 'SHA-256', 32], 0x0805: ['RSA-PSS', 'SHA-384', 48], 0x0806: ['RSA-PSS', 'SHA-512', 64],
}

export async function pedirConCertificadoFijado(con: Conexion, host: string, ruta: string, huella: string): Promise<{ estado: number; cuerpo: string }> {
  let pendiente: Bytes = new Uint8Array(0)
  const leer = async (n: number): Promise<Bytes | null> => {
    const trozo = new Uint8Array(16384)
    while (pendiente.length < n) {
      const leidos = await con.read(trozo)
      if (leidos === null) return null
      pendiente = unir(pendiente, trozo.subarray(0, leidos))
    }
    const r = pendiente.slice(0, n)
    pendiente = pendiente.slice(n)
    return r
  }
  const escribir = async (d: Bytes) => { for (let i = 0; i < d.length;) i += await con.write(d.subarray(i)) }
  const registro = (tipo: number, d: Bytes) => unir([tipo, 3, 3], vec(2, d))

  let cifrado: { clave: CryptoKey; iv: Bytes } | null = null
  let descifrado: { clave: CryptoKey; iv: Bytes } | null = null
  let secEnvio = 0, secRecibo = 0
  const aad = (sec: number, tipo: number, largo: number) => unir([0, 0, 0, 0, 0, 0, ...u16(sec), tipo, 3, 3], u16(largo))

  const leerRegistro = async () => {
    const cab = await leer(5)
    if (!cab) return null
    const cuerpo = await leer(num(cab, 3, 2))
    if (!cuerpo) throw new Error('TLS: respuesta cortada')
    if (!descifrado || cab[0] === 20) return { tipo: cab[0], datos: cuerpo }
    const explicito = cuerpo.subarray(0, 8)
    const datos = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unir(descifrado.iv, explicito), additionalData: aad(secRecibo++, cab[0], cuerpo.length - 24) },
      descifrado.clave, cuerpo.subarray(8))
    return { tipo: cab[0], datos: new Uint8Array(datos) }
  }
  const enviarCifrado = async (tipo: number, d: Bytes) => {
    const explicito = unir([0, 0, 0, 0, 0, 0, ...u16(secEnvio)])
    const c = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: unir(cifrado!.iv, explicito), additionalData: aad(secEnvio++, tipo, d.length) }, cifrado!.clave, d))
    await escribir(registro(tipo, unir(explicito, c)))
  }

  // Mensajes del saludo: pueden venir varios por registro o partidos entre registros
  const saludo: Bytes[] = []
  let resto: Bytes = new Uint8Array(0)
  const mensaje = async (tipo: number): Promise<Bytes> => {
    while (resto.length < 4 || resto.length < 4 + num(resto, 1, 3)) {
      const r = await leerRegistro()
      if (!r || r.tipo !== 22) throw new Error(`TLS: el servidor cortó el saludo${r?.tipo === 21 ? ` (alerta ${r.datos[1]})` : ''}`)
      resto = unir(resto, r.datos)
    }
    const total = 4 + num(resto, 1, 3)
    const m = resto.slice(0, total)
    if (m[0] !== tipo) throw new Error(`TLS: se esperaba el mensaje ${tipo} y llegó ${m[0]}`)
    resto = resto.slice(total)
    saludo.push(m)
    return m.slice(4)
  }
  const nuevoMensaje = (tipo: number, d: Bytes) => {
    const m = unir([tipo], vec(3, d))
    saludo.push(m)
    return m
  }

  const azarCliente = crypto.getRandomValues(new Uint8Array(32))
  const ext = (id: number, d: ArrayLike<number>) => unir(u16(id), vec(2, d))
  const extensiones = unir(
    ext(0, vec(2, unir([0], vec(2, texto(host))))), // SNI
    ext(10, vec(2, u16(23))), // curva P-256
    ext(11, [1, 0]),
    ext(13, vec(2, Object.keys(FIRMAS).flatMap((k) => u16(Number(k))))),
    ext(0xff01, [0]))
  await escribir(registro(22, nuevoMensaje(1, unir([3, 3], azarCliente, [0], vec(2, [...u16(0xc02f), ...u16(0xc030)]), [1, 0], vec(2, extensiones)))))

  const serverHello = await mensaje(2)
  const azarServidor = serverHello.slice(2, 34)
  const suite = num(serverHello, 35 + serverHello[34], 2)
  if (suite !== 0xc02f && suite !== 0xc030) throw new Error('TLS: el servidor eligió un cifrado no admitido')
  const [hash, largoClave] = suite === 0xc02f ? ['SHA-256', 16] : ['SHA-384', 32]

  const certificados = await mensaje(11)
  const certificado = certificados.slice(6, 6 + num(certificados, 3, 3))
  const recibida = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', certificado)))
  if (recibida !== huella) throw new Error(`TLS: certificado distinto del fijado (${recibida})`)

  const intercambio = await mensaje(12)
  const finParametros = 4 + intercambio[3]
  if (intercambio[0] !== 3 || num(intercambio, 1, 2) !== 23) throw new Error('TLS: curva no admitida')
  const firma = FIRMAS[num(intercambio, finParametros, 2)]
  if (!firma) throw new Error('TLS: firma no admitida')
  const claveServidor = await crypto.subtle.importKey('spki', clavePublica(certificado), { name: firma[0], hash: firma[1] }, false, ['verify'])
  const autentico = await crypto.subtle.verify(
    { name: firma[0], saltLength: firma[2] }, claveServidor,
    intercambio.slice(finParametros + 4, finParametros + 4 + num(intercambio, finParametros + 2, 2)),
    unir(azarCliente, azarServidor, intercambio.subarray(0, finParametros)))
  if (!autentico) throw new Error('TLS: el servidor no probó tener la clave del certificado')
  await mensaje(14)

  const ecdh = { name: 'ECDH', namedCurve: 'P-256' }
  const propias = await crypto.subtle.generateKey(ecdh, false, ['deriveBits'])
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', propias.publicKey))
  const ajena = await crypto.subtle.importKey('raw', intercambio.slice(4, finParametros), ecdh, false, [])
  const premaestro = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ajena }, propias.privateKey, 256))
  const maestro = await prf(hash, premaestro, 'master secret', unir(azarCliente, azarServidor), 48)
  const bloque = await prf(hash, maestro, 'key expansion', unir(azarServidor, azarCliente), 2 * largoClave + 8)
  const aes = (i: number) => crypto.subtle.importKey('raw', bloque.slice(i, i + largoClave), 'AES-GCM', false, ['encrypt', 'decrypt'])
  cifrado = { clave: await aes(0), iv: bloque.slice(2 * largoClave, 2 * largoClave + 4) }

  await escribir(registro(22, nuevoMensaje(16, vec(1, publica))))
  await escribir(registro(20, new Uint8Array([1])))
  const resumen = async () => new Uint8Array(await crypto.subtle.digest(hash, unir(...saludo)))
  await enviarCifrado(22, nuevoMensaje(20, await prf(hash, maestro, 'client finished', await resumen(), 12)))

  const cambio = await leerRegistro()
  if (cambio?.tipo !== 20) throw new Error('TLS: el servidor rechazó el saludo')
  descifrado = { clave: await aes(largoClave), iv: bloque.slice(2 * largoClave + 4) }
  const esperado = await prf(hash, maestro, 'server finished', await resumen(), 12)
  if (hex(await mensaje(20)) !== hex(esperado)) throw new Error('TLS: saludo final inválido')

  await enviarCifrado(23, texto(`GET ${ruta} HTTP/1.0\r\nHost: ${host}\r\nUser-Agent: FormosaAlerta\r\nConnection: close\r\n\r\n`))
  const partes: Bytes[] = []
  let total = 0
  for (let r = await leerRegistro(); r && r.tipo !== 21; r = await leerRegistro()) {
    if (r.tipo !== 23) continue
    partes.push(r.datos)
    total += r.datos.length
    if (total > 2_000_000) throw new Error('TLS: respuesta demasiado grande')
  }
  const respuesta = new TextDecoder().decode(unir(...partes))
  const corte = respuesta.indexOf('\r\n\r\n')
  const cabeceras = respuesta.slice(0, corte)
  const cuerpo = respuesta.slice(corte + 4)
  const declarado = Number(cabeceras.match(/^content-length:\s*(\d+)/im)?.[1] ?? NaN)
  if (corte < 0 || texto(cuerpo).length < (declarado || 0)) throw new Error('TLS: respuesta incompleta')
  return { estado: Number(cabeceras.split(' ')[1]), cuerpo }
}
