// Acceso público a Supabase. La clave "publishable" es pública por diseño: los permisos los fija RLS.
export const SUPABASE_URL = 'https://kwsfdfpicqciqcrzslms.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_IaQfxO2HE4ZAlCZkrnW1-A_8Pkfsb9-'

export const CATEGORIAS: Record<string, string> = {
  calle_inundada: 'Calle inundada',
  calle_cortada: 'Calle cortada',
  agua_en_viviendas: 'Ingreso de agua en viviendas',
  barrio_anegado: 'Barrio anegado',
  falta_agua: 'Falta de agua potable',
  servicio_cortado: 'Corte de luz u otro servicio',
}

export const ESTADOS_CENTRO: Record<string, string> = {
  operativo: 'Operativo', proximo: 'Casi completo', completo: 'Completo', cerrado: 'Cerrado', sin_confirmar: 'Sin confirmar',
}

export type Reporte = { id: number; creado: string; categoria: string; lat: number; lon: number; nota: string | null }
export type Centro = {
  id: number; ciudad: string; nombre: string; direccion: string | null; telefono: string | null; servicios: string | null
  lat: number | null; lon: number | null; estado: string; capacidad: number | null; alojados: number | null; actualizado: string
}
export type Aviso = { id: number; creado: string; nivel: string; ciudad: string; titulo: string; texto: string; fuente: string }

async function api<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(20_000),
  })
  const texto = await r.text()
  const datos = texto ? JSON.parse(texto) : null
  if (!r.ok) throw new Error(datos?.message ?? `Error ${r.status}`)
  return datos as T
}

export type Comunidad = { reportes: Reporte[]; centros: Centro[]; avisos: Aviso[] }

/** Falla si la base todavía no está instalada o no responde. */
export async function cargarComunidad(): Promise<Comunidad> {
  const [reportes, centros, avisos] = await Promise.all([
    api<Reporte[]>('rpc/reportes_publicos', {}),
    api<Centro[]>('centros?select=*&order=ciudad,nombre'),
    api<Aviso[]>('avisos?select=*&vigente=is.true&order=creado.desc'),
  ])
  return { reportes, centros, avisos }
}

export const enviarReporte = (categoria: string, descripcion: string, [lon, lat]: [number, number]) =>
  api('rpc/crear_reporte', { p_categoria: categoria, p_descripcion: descripcion, p_lat: lat, p_lon: lon })
