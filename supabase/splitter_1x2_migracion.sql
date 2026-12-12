-- ============================================================
-- Splitter 1x2 para las NAP
-- Ejecuta esto una sola vez en el SQL Editor de Supabase.
-- ============================================================

-- La tabla naps solo aceptaba 1x4 y 1x8: se reemplaza esa restricción
-- por una que también acepte 1x2.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.naps'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%1x4%'
  loop
    execute format('alter table naps drop constraint %I', r.conname);
  end loop;
  alter table naps add constraint naps_tipo_check check (tipo in ('1x2', '1x4', '1x8'));
end $$;

-- Verificación: debe mostrar la restricción con '1x2'
select conname, pg_get_constraintdef(oid) as definicion
from pg_constraint
where conrelid = 'public.naps'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%tipo%';
