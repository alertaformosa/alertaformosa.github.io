-- Reportes ciudadanos, centros de evacuados, avisos, administradores y auditoría.
create schema if not exists privado;
revoke all on schema privado from public;
create table privado.sal (valor text not null);
insert into privado.sal values (gen_random_uuid()::text);

create table public.admins (
  user_id uuid primary key references auth.users on delete cascade,
  rol text not null default 'operador' check (rol in ('superadmin', 'operador'))
);

create function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

create table public.reportes (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  categoria text not null check (categoria in ('calle_inundada', 'calle_cortada', 'agua_en_viviendas', 'barrio_anegado', 'falta_agua', 'servicio_cortado')),
  descripcion text check (char_length(descripcion) <= 500),
  lat double precision not null check (lat between -26.4 and -25.1),
  lon double precision not null check (lon between -58.4 and -57.5),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'verificado', 'rechazado', 'derivado', 'resuelto')),
  nota_publica text check (char_length(nota_publica) <= 200),
  origen text
);
create index reportes_estado on public.reportes (estado, creado desc);
create index reportes_origen on public.reportes (origen, creado desc);

create table public.centros (
  id bigint generated always as identity primary key,
  ciudad text not null check (ciudad in ('Formosa', 'Clorinda')),
  nombre text not null check (char_length(nombre) between 2 and 120),
  direccion text, telefono text, servicios text,
  lat double precision, lon double precision,
  estado text not null default 'sin_confirmar' check (estado in ('operativo', 'proximo', 'completo', 'cerrado', 'sin_confirmar')),
  capacidad int check (capacidad >= 0), alojados int check (alojados >= 0),
  actualizado timestamptz not null default now()
);

create table public.avisos (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  nivel text not null check (nivel in ('informativa', 'preventiva', 'atencion', 'alerta', 'emergencia')),
  ciudad text not null check (ciudad in ('Formosa', 'Clorinda', 'Ambas')),
  titulo text not null check (char_length(titulo) between 3 and 120),
  texto text not null check (char_length(texto) <= 600),
  fuente text not null check (char_length(fuente) between 2 and 120),
  vigente boolean not null default true
);

create table public.auditoria (
  id bigint generated always as identity primary key,
  cuando timestamptz not null default now(),
  quien uuid, tabla text not null, accion text not null, antes jsonb, despues jsonb
);

create function public.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria (quien, tabla, accion, antes, despues)
  values (auth.uid(), tg_table_name, tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) - 'origen' end,
    case when tg_op <> 'DELETE' then to_jsonb(new) - 'origen' end);
  return coalesce(new, old);
end $$;

create trigger auditar_reportes after update or delete on public.reportes for each row execute function public.auditar();
create trigger auditar_centros after insert or update or delete on public.centros for each row execute function public.auditar();
create trigger auditar_avisos after insert or update or delete on public.avisos for each row execute function public.auditar();

-- Única vía de alta para el público: valida, limita por origen y evita duplicados
create function public.crear_reporte(p_categoria text, p_descripcion text, p_lat double precision, p_lon double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare
  cab json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_origen text := md5((select valor from privado.sal) || coalesce(cab ->> 'cf-connecting-ip', cab ->> 'x-forwarded-for', ''));
begin
  if (select count(*) from public.reportes where origen = v_origen and creado > now() - interval '1 hour') >= 5 then
    raise exception 'Llegaste al máximo de reportes por hora. Si es urgente, llamá al 911.';
  end if;
  if (select count(*) from public.reportes where creado > now() - interval '1 hour') >= 500 then
    raise exception 'Hay demasiados reportes en este momento. Si es urgente, llamá al 911.';
  end if;
  if exists (select 1 from public.reportes where origen = v_origen and categoria = p_categoria
             and abs(lat - p_lat) < 0.0005 and abs(lon - p_lon) < 0.0005 and creado > now() - interval '30 minutes') then
    raise exception 'Ese reporte ya fue enviado.';
  end if;
  insert into public.reportes (categoria, descripcion, lat, lon, origen)
  values (p_categoria, nullif(trim(p_descripcion), ''), p_lat, p_lon, v_origen);
end $$;

-- Lo único que ve el público: reportes verificados, sin descripción libre y con ubicación aproximada (~100 m)
create function public.reportes_publicos()
returns table (id bigint, creado timestamptz, categoria text, lat double precision, lon double precision, nota text)
language sql stable security definer set search_path = '' as $$
  select id, creado, categoria, round(lat::numeric, 3)::float8, round(lon::numeric, 3)::float8, nota_publica
  from public.reportes
  where estado = 'verificado' and creado > now() - interval '7 days'
  order by creado desc limit 500
$$;

alter table public.admins enable row level security;
alter table public.reportes enable row level security;
alter table public.centros enable row level security;
alter table public.avisos enable row level security;
alter table public.auditoria enable row level security;

revoke all on public.admins, public.reportes, public.auditoria from anon, authenticated;
revoke all on public.centros, public.avisos from anon, authenticated;
grant select on public.centros, public.avisos to anon;
grant select, insert, update, delete on public.centros, public.avisos to authenticated;
grant select, update on public.reportes to authenticated;
grant select on public.auditoria to authenticated;

create policy admin_reportes on public.reportes for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy centros_publicos on public.centros for select to anon, authenticated using (true);
create policy admin_centros on public.centros for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy avisos_publicos on public.avisos for select to anon, authenticated using (vigente or public.es_admin());
create policy admin_avisos on public.avisos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy admin_auditoria on public.auditoria for select to authenticated using (public.es_admin());

revoke all on function public.crear_reporte(text, text, double precision, double precision), public.reportes_publicos(), public.es_admin(), public.auditar() from public;
grant execute on function public.crear_reporte(text, text, double precision, double precision), public.reportes_publicos() to anon, authenticated;
grant execute on function public.es_admin() to anon, authenticated;
