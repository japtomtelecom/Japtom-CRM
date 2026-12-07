-- ============================================================
-- NAPs (cajas de distribución con splitter 1x4 / 1x8)
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- ============================================================

-- Una fila por NAP: se identifica por ciudad y nombre (ej. NAP-01).
create table if not exists naps (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  ciudad text not null check (ciudad in ('El Alto', 'Tarija', 'Copacabana')),
  tipo text not null check (tipo in ('1x4', '1x8')),
  ubicacion text,                                   -- dirección o referencia (poste, esquina…)
  hilo_entrada int check (hilo_entrada between 1 and 12), -- color del hilo que alimenta la NAP
  notas text,
  created_at timestamptz not null default now()
);

-- No puede haber dos NAP con el mismo nombre en la misma ciudad.
create unique index if not exists naps_ciudad_nombre_uq on naps (ciudad, lower(nombre));

-- Un puerto del splitter ocupado, reservado o dañado. El color del hilo lo
-- define el número de puerto (1 azul, 2 naranja, 3 verde, 4 marrón…), así
-- que no se guarda: un puerto sin fila está libre.
create table if not exists nap_puertos (
  id uuid primary key default gen_random_uuid(),
  nap_id uuid not null references naps(id) on delete cascade,
  puerto int not null check (puerto between 1 and 8),
  cliente_id uuid references clientes(id) on delete set null,
  etiqueta text,                                    -- nombre libre si no es un cliente del CRM
  estado text not null default 'ocupado' check (estado in ('ocupado', 'reservado', 'danado')),
  created_at timestamptz not null default now(),
  unique (nap_id, puerto)
);

-- Un cliente solo puede estar en un puerto a la vez.
create unique index if not exists nap_puertos_cliente_uq on nap_puertos (cliente_id) where cliente_id is not null;

alter table naps enable row level security;
alter table nap_puertos enable row level security;

-- Todos los usuarios con sesión ven el esquema; solo el administrador lo edita.
drop policy if exists "naps_select" on naps;
create policy "naps_select" on naps for select using (auth.role() = 'authenticated');
drop policy if exists "naps_write" on naps;
create policy "naps_write" on naps for all using (es_admin()) with check (es_admin());

drop policy if exists "nap_puertos_select" on nap_puertos;
create policy "nap_puertos_select" on nap_puertos for select using (auth.role() = 'authenticated');
drop policy if exists "nap_puertos_write" on nap_puertos;
create policy "nap_puertos_write" on nap_puertos for all using (es_admin()) with check (es_admin());

-- Verificación: deben aparecer las dos tablas
select table_name from information_schema.tables where table_name in ('naps', 'nap_puertos') order by 1;
