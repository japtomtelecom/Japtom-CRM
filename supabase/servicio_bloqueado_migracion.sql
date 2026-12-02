-- ============================================================
-- Estado del servicio (bloqueado) visible en el CRM
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- ============================================================
-- "Bloqueado" = el usuario PPPoE del cliente está deshabilitado en su
-- MikroTik (botón "Bloquear servicio"). Hasta ahora ese dato solo existía
-- dentro del router; esta columna lo guarda en el CRM para poder mostrarlo
-- en las listas sin tener que consultar el router cada vez.
--
-- No se toca la vista v_clientes_estado: las pantallas leen esta columna
-- directamente de `clientes`.
alter table clientes
  add column if not exists servicio_bloqueado boolean not null default false;

-- Verificación: debe mostrar la columna nueva
select column_name, data_type, column_default
from information_schema.columns
where table_name = 'clientes' and column_name = 'servicio_bloqueado';
