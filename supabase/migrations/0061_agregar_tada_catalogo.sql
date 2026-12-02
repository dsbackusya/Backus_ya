-- Agrega productos nuevos al catalogo de Tada SIN tocar los que ya estan. El catalogo es el mismo en todas las sedes:
-- el producto se agrega a las 3; la sede que lo agrega fija su estado y las demas quedan "sin dato".
-- security definer: la tienda solo puede escribir su sede, pero el catalogo comun se completa en todas.
create or replace function public.agregar_tada_catalogo(p_sede smallint, p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  v_max integer;
  n integer;
  v_add integer := 0;
  v_total integer;
begin
  if not public.puede_escribir(p_sede) then
    raise exception 'Sin permiso para escribir en esta sede';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'La lista debe ser un arreglo';
  end if;

  select count(distinct lower(btrim(t.v->>'d'))) into v_total
  from jsonb_array_elements(p_filas) as t(v) where btrim(coalesce(t.v->>'d', '')) <> '';

  for s in select id from public.sedes order by id loop
    select coalesce(max(posicion), 0) into v_max from public.tada_catalogo where sede_id = s.id;
    with nuevos as (
      select distinct on (lower(btrim(t.v->>'d')))
             btrim(t.v->>'d') as d,
             nullif(replace(coalesce(t.v->>'p', ''), ',', ''), '')::numeric as p,
             (t.v->>'on')::boolean as activo,
             t.ord
      from jsonb_array_elements(p_filas) with ordinality as t(v, ord)
      where btrim(coalesce(t.v->>'d', '')) <> ''
      order by lower(btrim(t.v->>'d')), t.ord
    ), faltan as (
      select * from nuevos x
      where not exists (select 1 from public.tada_catalogo c
                        where c.sede_id = s.id and lower(btrim(c.descripcion)) = lower(x.d))
    )
    insert into public.tada_catalogo (sede_id, posicion, descripcion, precio, activo, extraido_en)
    select s.id, v_max + (row_number() over (order by f.ord))::int, f.d, f.p,
           case when s.id = p_sede then f.activo else null end,
           (now() at time zone 'America/Lima')::date
    from faltan f;
    get diagnostics n = row_count;
    if s.id = p_sede then v_add := n; end if;
  end loop;

  return jsonb_build_object('agregados', v_add, 'existentes', greatest(v_total - v_add, 0));
end $$;
revoke execute on function public.agregar_tada_catalogo(smallint, jsonb) from public, anon;
grant  execute on function public.agregar_tada_catalogo(smallint, jsonb) to authenticated;
