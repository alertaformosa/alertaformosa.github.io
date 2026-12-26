import { createClient, type Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { CATEGORIAS, ESTADOS_CENTRO, SUPABASE_KEY, SUPABASE_URL } from './backend'
import { fmtFecha } from './data'
import { Icono } from './paneles'

const db = createClient(SUPABASE_URL, SUPABASE_KEY)
const NIVELES = ['informativa', 'preventiva', 'atencion', 'alerta', 'emergencia']
const ESTADOS = ['pendiente', 'verificado', 'derivado', 'resuelto', 'rechazado']
type Fila = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export default function Admin() {
  const [sesion, setSesion] = useState<Session | null>(null)
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSesion(data.session))
    const { data } = db.auth.onAuthStateChange((_, s) => setSesion(s))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    setAdmin(null)
    if (sesion) db.rpc('es_admin').then(({ data }) => setAdmin(data === true))
  }, [sesion?.user.id])

  const ingresar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const { error } = await db.auth.signInWithPassword({ email: String(f.get('email')), password: String(f.get('clave')) })
    setError(error ? 'Correo o contraseña incorrectos.' : '')
  }

  return <div className="admin">
    <header><h1><Icono n="shield-lock" /> Formosa Alerta · Administración</h1><a href="#">Volver al mapa</a>
      {sesion && <button onClick={() => db.auth.signOut()}>Salir</button>}</header>
    {!sesion ? <form className="ingreso" onSubmit={ingresar}>
      <label>Correo<input name="email" type="email" autoComplete="username" required /></label>
      <label>Contraseña<input name="clave" type="password" autoComplete="current-password" required /></label>
      <button className="principal">Ingresar</button>
      {error && <p className="nota fuerte">{error}</p>}
    </form> : admin === false ? <p>Tu usuario no tiene permisos de administración.</p> : admin ? <Tablero /> : <p>Comprobando permisos…</p>}
  </div>
}

function useTabla(tabla: string) {
  const [filas, setFilas] = useState<Fila[]>([])
  const [error, setError] = useState('')
  const leer = useCallback(async () => {
    const { data, error } = await db.from(tabla).select('*').order('id', { ascending: false }).limit(300)
    setError(error?.message ?? '')
    setFilas(data ?? [])
  }, [tabla])
  useEffect(() => {
    leer()
    const id = setInterval(leer, 60_000)
    return () => clearInterval(id)
  }, [leer])
  const hacer = async (op: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await op
    if (error) setError(error.message)
    else await leer()
  }
  return { filas, error, hacer }
}

function descargar(nombre: string, filas: Fila[]) {
  if (!filas.length) return
  const cols = Object.keys(filas[0]).filter((c) => c !== 'origen')
  // Se antepone ' a los textos que una planilla podría ejecutar como fórmula
  const celda = (v: unknown) => `"${String(v ?? '').replace(/^([=+\-@])(?!\d)/, "'$1").replace(/"/g, '""')}"`
  const csv = [cols.join(','), ...filas.map((f) => cols.map((c) => celda(f[c])).join(','))].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }))
  a.download = `${nombre}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

function Tablero() {
  const [ver, setVer] = useState<'reportes' | 'centros' | 'avisos' | 'auditoria'>('reportes')
  return <>
    <nav>{(['reportes', 'centros', 'avisos', 'auditoria'] as const).map((v) =>
      <button key={v} className={v === ver ? 'activa' : ''} onClick={() => setVer(v)}>{v}</button>)}</nav>
    {ver === 'reportes' && <Reportes />}
    {ver === 'centros' && <Centros />}
    {ver === 'avisos' && <Avisos />}
    {ver === 'auditoria' && <Auditoria />}
  </>
}

function Reportes() {
  const { filas, error, hacer } = useTabla('reportes')
  const [filtro, setFiltro] = useState('pendiente')
  const lista = filas.filter((f) => f.estado === filtro)
  const cambiar = (id: number, cambios: Fila) => hacer(db.from('reportes').update(cambios).eq('id', id))
  return <section>
    <div className="barra">
      <select value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Estado">
        {ESTADOS.map((e) => <option key={e} value={e}>{e} ({filas.filter((f) => f.estado === e).length})</option>)}
      </select>
      <button onClick={() => descargar('reportes', filas)}><Icono n="download" /> Exportar CSV</button>
    </div>
    {error && <p className="nota fuerte">{error}</p>}
    {!lista.length && <p>No hay reportes en este estado.</p>}
    {lista.map((r) => <article key={r.id}>
      <b>{CATEGORIAS[r.categoria]}</b> <small>#{r.id} · {fmtFecha(r.creado)}</small>
      {r.descripcion && <p>{r.descripcion}</p>}
      <a href={`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lon}`} target="_blank" rel="noreferrer"><Icono n="geo-alt" /> Ver ubicación</a>
      <label>Nota pública<input defaultValue={r.nota_publica ?? ''} maxLength={200} onBlur={(e) => e.target.value !== (r.nota_publica ?? '') && cambiar(r.id, { nota_publica: e.target.value || null })} /></label>
      <div className="barra">{ESTADOS.filter((e) => e !== r.estado).map((e) =>
        <button key={e} onClick={() => cambiar(r.id, { estado: e })}>Pasar a {e}</button>)}</div>
    </article>)}
  </section>
}

function Centros() {
  const { filas, error, hacer } = useTabla('centros')
  const guardar = (e: React.FormEvent<HTMLFormElement>, id?: number) => {
    e.preventDefault()
    const f = e.currentTarget
    const d: Fila = Object.fromEntries(new FormData(f))
    for (const k of Object.keys(d)) if (d[k] === '') d[k] = null
    for (const k of ['lat', 'lon', 'capacidad', 'alojados']) if (d[k] != null) d[k] = Number(String(d[k]).replace(',', '.'))
    d.actualizado = new Date().toISOString()
    hacer(id ? db.from('centros').update(d).eq('id', id) : db.from('centros').insert(d))
    if (!id) f.reset()
  }
  const formulario = (c: Fila) => <form key={c.id ?? 'nuevo'} className="grilla-form" onSubmit={(e) => guardar(e, c.id)}>
    <label>Nombre<input name="nombre" defaultValue={c.nombre} required minLength={2} /></label>
    <label>Localidad<select name="ciudad" defaultValue={c.ciudad ?? 'Formosa'}><option>Formosa</option><option>Clorinda</option></select></label>
    <label>Estado<select name="estado" defaultValue={c.estado ?? 'sin_confirmar'}>{Object.entries(ESTADOS_CENTRO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Dirección<input name="direccion" defaultValue={c.direccion ?? ''} /></label>
    <label>Teléfono<input name="telefono" defaultValue={c.telefono ?? ''} /></label>
    <label>Servicios<input name="servicios" defaultValue={c.servicios ?? ''} /></label>
    <label>Capacidad<input name="capacidad" type="number" min="0" defaultValue={c.capacidad ?? ''} /></label>
    <label>Personas alojadas<input name="alojados" type="number" min="0" defaultValue={c.alojados ?? ''} /></label>
    <label>Latitud<input name="lat" defaultValue={c.lat ?? ''} placeholder="-26.18" pattern="-?\d+([.,]\d+)?" /></label>
    <label>Longitud<input name="lon" defaultValue={c.lon ?? ''} placeholder="-58.17" pattern="-?\d+([.,]\d+)?" /></label>
    <button className="principal">{c.id ? 'Guardar cambios' : 'Agregar centro'}</button>
    {c.id && <button type="button" onClick={() => confirm(`¿Eliminar "${c.nombre}"?`) && hacer(db.from('centros').delete().eq('id', c.id))}>Eliminar</button>}
  </form>
  return <section>
    {error && <p className="nota fuerte">{error}</p>}
    <details><summary><Icono n="plus-circle" /> Nuevo centro de evacuados</summary>{formulario({})}</details>
    {filas.map((c) => <details key={c.id}><summary>{c.nombre} · {c.ciudad} · {ESTADOS_CENTRO[c.estado]}</summary>{formulario(c)}</details>)}
  </section>
}

function Avisos() {
  const { filas, error, hacer } = useTabla('avisos')
  const publicar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = e.currentTarget
    if (!confirm('El aviso se publica de inmediato para todos. ¿Continuar?')) return
    hacer(db.from('avisos').insert(Object.fromEntries(new FormData(f)) as Fila))
    f.reset()
  }
  return <section>
    {error && <p className="nota fuerte">{error}</p>}
    <form className="grilla-form" onSubmit={publicar}>
      <label>Gravedad<select name="nivel">{NIVELES.map((n) => <option key={n}>{n}</option>)}</select></label>
      <label>Localidad<select name="ciudad"><option>Ambas</option><option>Formosa</option><option>Clorinda</option></select></label>
      <label>Título<input name="titulo" required minLength={3} maxLength={120} /></label>
      <label>Texto<textarea name="texto" required maxLength={600} rows={3} /></label>
      <label>Fuente / autoridad<input name="fuente" required maxLength={120} /></label>
      <button className="principal">Publicar aviso</button>
      <p className="nota">No publiques órdenes de evacuación sin autorización de la autoridad competente.</p>
    </form>
    {filas.map((a) => <article key={a.id}><b>{a.titulo}</b> <small>{a.nivel} · {a.ciudad} · {fmtFecha(a.creado)} · {a.vigente ? 'vigente' : 'dado de baja'}</small>
      <p>{a.texto}</p>
      <button onClick={() => hacer(db.from('avisos').update({ vigente: !a.vigente }).eq('id', a.id))}>{a.vigente ? 'Dar de baja' : 'Volver a publicar'}</button></article>)}
  </section>
}

function Auditoria() {
  const { filas, error } = useTabla('auditoria')
  return <section>
    {error && <p className="nota fuerte">{error}</p>}
    <button onClick={() => descargar('auditoria', filas.map((f) => ({ ...f, antes: JSON.stringify(f.antes), despues: JSON.stringify(f.despues) })))}><Icono n="download" /> Exportar CSV</button>
    <table><thead><tr><th>Fecha</th><th>Tabla</th><th>Acción</th><th>Usuario</th></tr></thead><tbody>
      {filas.map((f) => <tr key={f.id}><td>{fmtFecha(f.cuando)}</td><td>{f.tabla}</td><td>{f.accion}</td><td>{String(f.quien ?? '').slice(0, 8)}</td></tr>)}
    </tbody></table>
  </section>
}
