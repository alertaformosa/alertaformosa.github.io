// Prueba la migración y sus permisos en un Postgres embebido, imitando los roles de Supabase
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

const ADMIN = '00000000-0000-0000-0000-000000000001'
const OTRO = '00000000-0000-0000-0000-000000000002'
const db = new PGlite()

const como = async (rol: 'anon' | 'authenticated', uid: string, sql: string, ip = '1.1.1.1') => {
  await db.exec(`reset role; select set_config('test.uid', '${uid}', false); select set_config('request.headers', '{"cf-connecting-ip":"${ip}"}', false); set role ${rol}`)
  try { return (await db.query(sql)).rows as Record<string, unknown>[] } finally { await db.exec('reset role') }
}
const anon = (sql: string, ip?: string) => como('anon', '', sql, ip)
const reportar = (lat = -26.18, ip?: string) => anon(`select crear_reporte('calle_cortada', 'Juan, casa 4', ${lat}, -58.17)`, ip)

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    insert into auth.users values ('${ADMIN}'), ('${OTRO}');`)
  await db.exec(readFileSync('supabase/migrations/20261226000000_ciudadania.sql', 'utf8'))
  await db.exec(`insert into admins values ('${ADMIN}', 'superadmin')`)
}, 60_000)

describe('público', () => {
  it('puede reportar pero no leer la tabla ni la auditoría', async () => {
    await reportar()
    await expect(anon('select * from reportes')).rejects.toThrow(/permission denied/)
    await expect(anon('select * from auditoria')).rejects.toThrow(/permission denied/)
    await expect(anon('select * from admins')).rejects.toThrow(/permission denied/)
    await expect(anon(`insert into reportes (categoria, lat, lon) values ('calle_cortada', -26.2, -58.2)`)).rejects.toThrow(/permission denied/)
  })
  it('no ve reportes sin verificar', async () => {
    expect(await anon('select * from reportes_publicos()')).toHaveLength(0)
  })
  it('no puede duplicar, salir de la zona ni superar el límite', async () => {
    await expect(reportar()).rejects.toThrow(/ya fue enviado/)
    await expect(reportar(-34.6)).rejects.toThrow()
    for (let i = 1; i < 5; i++) await reportar(-26.18 - i / 100)
    await expect(reportar(-26.3)).rejects.toThrow(/máximo/)
    await reportar(-26.3, '2.2.2.2')
  })
  it('no puede crear avisos ni centros', async () => {
    await expect(anon(`insert into avisos (nivel, ciudad, titulo, texto, fuente) values ('alerta','Ambas','Falso','x','yo')`)).rejects.toThrow(/permission denied/)
    await expect(anon(`insert into centros (ciudad, nombre) values ('Formosa','Falso')`)).rejects.toThrow(/permission denied/)
  })
})

describe('usuario registrado sin rol', () => {
  it('no ve ni modifica nada reservado', async () => {
    expect(await como('authenticated', OTRO, 'select * from reportes')).toHaveLength(0)
    expect(await como('authenticated', OTRO, `update reportes set estado='verificado' returning id`)).toHaveLength(0)
    await expect(como('authenticated', OTRO, `insert into centros (ciudad, nombre) values ('Formosa','Falso')`)).rejects.toThrow(/row-level security/)
    await expect(como('authenticated', OTRO, `insert into admins values ('${OTRO}')`)).rejects.toThrow(/permission denied/)
  })
})

describe('administrador', () => {
  it('verifica y el público ve ubicación aproximada sin descripción', async () => {
    await como('authenticated', ADMIN, `update reportes set estado='verificado', nota_publica='Calle cortada' where id = 1`)
    const [r] = await anon('select * from reportes_publicos()')
    expect(Object.keys(r).sort()).toEqual(['categoria', 'creado', 'id', 'lat', 'lon', 'nota'])
    expect(JSON.stringify(r)).not.toContain('Juan')
  })
  it('publica centros y avisos, y queda auditado', async () => {
    await como('authenticated', ADMIN, `insert into centros (ciudad, nombre) values ('Clorinda','Polideportivo')`)
    await como('authenticated', ADMIN, `insert into avisos (nivel, ciudad, titulo, texto, fuente, vigente) values ('alerta','Ambas','Aviso viejo','x','DC', false)`)
    expect(await anon('select * from centros')).toHaveLength(1)
    expect(await anon('select * from avisos')).toHaveLength(0)
    const log = await como('authenticated', ADMIN, 'select tabla, despues from auditoria')
    expect(log.map((l) => l.tabla).sort()).toEqual(['avisos', 'centros', 'reportes'])
    expect(JSON.stringify(log)).not.toContain('origen')
  })
})
