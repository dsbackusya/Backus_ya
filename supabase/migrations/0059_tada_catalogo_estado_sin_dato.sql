-- El catalogo de Tada es el mismo en todas las sedes, pero el estado (activo/apagado) es de cada tienda.
-- activo = null significa "sin dato" hasta que la tienda suba su lista.
alter table public.tada_catalogo alter column activo drop not null;
alter table public.tada_catalogo alter column activo drop default;

create or replace function public.reemplazar_tada_catalogo(p_sede smallint, p_filas jsonb, p_fecha date default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare n integer;
begin
  if not public.puede_escribir(p_sede) then
    raise exception 'Sin permiso para escribir en esta sede';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'La lista debe ser un arreglo';
  end if;
  delete from public.tada_catalogo where sede_id = p_sede;
  insert into public.tada_catalogo (sede_id, posicion, descripcion, precio, activo, extraido_en)
  select p_sede, t.ord::int, btrim(t.v->>'d'),
         nullif(replace(coalesce(t.v->>'p',''), ',', ''), '')::numeric,
         (t.v->>'on')::boolean,
         coalesce(p_fecha, (now() at time zone 'America/Lima')::date)
  from jsonb_array_elements(p_filas) with ordinality as t(v, ord)
  where btrim(coalesce(t.v->>'d', '')) <> '';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.reemplazar_tada_catalogo(smallint, jsonb, date) from public, anon;
grant  execute on function public.reemplazar_tada_catalogo(smallint, jsonb, date) to authenticated;

-- Misma lista (descripcion y precio) para Ate y Chorrillos, con estado "sin dato".
insert into public.tada_catalogo (sede_id, posicion, descripcion, precio, activo, extraido_en)
select s.id, c.posicion, c.descripcion, c.precio, null, c.extraido_en
from public.tada_catalogo c
cross join public.sedes s
where c.sede_id = 2 and s.id in (1, 3)
  and not exists (select 1 from public.tada_catalogo x where x.sede_id = s.id);
