-- ============================================================
-- Color propio para cada cable
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- (Requiere haber ejecutado antes cables_migracion.sql)
-- ============================================================

-- Color del trazado en formato #RRGGBB. Si queda vacío, el cable usa el
-- color de su tipo (troncal rojo, distribución azul, acometida gris).
alter table cables add column if not exists color text check (color ~ '^#[0-9A-Fa-f]{6}$');

-- Verificación: debe aparecer la columna color
select column_name, data_type from information_schema.columns
where table_name = 'cables' and column_name = 'color';
