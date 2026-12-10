-- ============================================================
-- Mapa de la red: ubicación de las NAP y nodos por ciudad
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- (Requiere haber ejecutado antes naps_migracion.sql)
-- ============================================================

-- 1. Coordenadas de cada NAP (se ponen desde el mapa o desde ✏️ en NAPs).
alter table naps add column if not exists lat double precision check (lat between -90 and 90);
alter table naps add column if not exists lng double precision check (lng between -180 and 180);

-- 2. Nodos: los puntos de la red donde hay equipos (OLT, router, torre…).
create table if not exists nodos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  ciudad text not null check (ciudad in ('El Alto', 'Tarija', 'Copacabana')),
  tipo text not null default 'OLT' check (tipo in ('OLT', 'Router', 'Torre', 'Otro')),
  direccion text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  notas text,
  created_at timestamptz not null default now()
);

create unique index if not exists nodos_ciudad_nombre_uq on nodos (ciudad, lower(nombre));

alter table nodos enable row level security;

-- Todos los usuarios con sesión ven el mapa; solo el administrador lo edita.
drop policy if exists "nodos_select" on nodos;
create policy "nodos_select" on nodos for select using (auth.role() = 'authenticated');
drop policy if exists "nodos_write" on nodos;
create policy "nodos_write" on nodos for all using (es_admin()) with check (es_admin());

-- Verificación: debe mostrar lat y lng en naps, y la tabla nodos
select table_name, column_name from information_schema.columns
where (table_name = 'naps' and column_name in ('lat', 'lng')) or table_name = 'nodos'
order by table_name, column_name;
