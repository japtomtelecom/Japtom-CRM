-- ============================================================
-- Rutas de cable (fibra) en el mapa
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- (Requiere haber ejecutado antes naps_migracion.sql y mapa_migracion.sql)
-- ============================================================

create table if not exists cables (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  ciudad text not null check (ciudad in ('El Alto', 'Tarija', 'Copacabana')),
  tipo text not null default 'Distribución' check (tipo in ('Troncal', 'Distribución', 'Acometida')),
  hilos int check (hilos between 1 and 864),            -- cantidad de hilos del cable
  instalacion text check (instalacion in ('Aéreo', 'Subterráneo')),
  puntos jsonb not null,                                -- trazado: [[lat, lng], [lat, lng], …]
  longitud_m numeric,                                   -- largo calculado del trazado
  origen_tipo text check (origen_tipo in ('nap', 'nodo')),
  origen_id uuid,
  destino_tipo text check (destino_tipo in ('nap', 'nodo')),
  destino_id uuid,
  notas text,
  created_at timestamptz not null default now()
);

create index if not exists cables_ciudad_idx on cables (ciudad);

alter table cables enable row level security;

-- Todos los usuarios con sesión ven los cables; solo el administrador los edita.
drop policy if exists "cables_select" on cables;
create policy "cables_select" on cables for select using (auth.role() = 'authenticated');
drop policy if exists "cables_write" on cables;
create policy "cables_write" on cables for all using (es_admin()) with check (es_admin());

-- Verificación: debe aparecer la tabla
select table_name from information_schema.tables where table_name = 'cables';
