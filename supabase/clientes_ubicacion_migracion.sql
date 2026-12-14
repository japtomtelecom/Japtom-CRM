-- ============================================================
-- Domicilio de cada cliente en el mapa
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- ============================================================

-- Coordenadas del domicilio. Se ponen desde la ficha del cliente o desde el mapa.
-- (La vista v_clientes_estado no se toca: las pantallas leen estas columnas
-- directamente de la tabla clientes.)
alter table clientes add column if not exists lat double precision check (lat between -90 and 90);
alter table clientes add column if not exists lng double precision check (lng between -180 and 180);

-- Verificación: deben aparecer lat y lng
select column_name, data_type from information_schema.columns
where table_name = 'clientes' and column_name in ('lat', 'lng') order by column_name;
