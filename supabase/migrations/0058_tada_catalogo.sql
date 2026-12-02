-- Catalogo de productos de Tada Delivery por sede (lo que se ve en seller.tadadelivery.com.pe/v2/inventory).
-- Alimenta Stock > Activacion de codigos. Cada sede ve y escribe solo la suya (mismas reglas que mbees).
create table public.tada_catalogo (
  id          bigint generated always as identity primary key,
  sede_id     smallint not null references public.sedes(id),
  posicion    integer  not null,
  descripcion text     not null,
  precio      numeric(10,2),
  activo      boolean  not null default false,
  extraido_en date     not null default ((now() at time zone 'America/Lima')::date),
  created_at  timestamptz not null default now()
);
create index tada_catalogo_sede_idx on public.tada_catalogo (sede_id, posicion);

alter table public.tada_catalogo enable row level security;
create policy tada_catalogo_select on public.tada_catalogo for select to authenticated using (public.puede_ver(sede_id));
create policy tada_catalogo_insert on public.tada_catalogo for insert to authenticated with check (public.puede_escribir(sede_id));
create policy tada_catalogo_update on public.tada_catalogo for update to authenticated
  using (public.puede_escribir(sede_id)) with check (public.puede_escribir(sede_id));
create policy tada_catalogo_delete on public.tada_catalogo for delete to authenticated using (public.puede_escribir(sede_id));

revoke all on public.tada_catalogo from public, anon;
grant select, insert, update, delete on public.tada_catalogo to authenticated;

-- Reemplaza de una vez el catalogo de una sede (security invoker: aplican las politicas de arriba).
-- p_filas = [{"d": "descripcion", "p": "10.50", "on": true}, ...]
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
         coalesce((t.v->>'on')::boolean, false),
         coalesce(p_fecha, (now() at time zone 'America/Lima')::date)
  from jsonb_array_elements(p_filas) with ordinality as t(v, ord)
  where btrim(coalesce(t.v->>'d', '')) <> '';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.reemplazar_tada_catalogo(smallint, jsonb, date) from public, anon;
grant  execute on function public.reemplazar_tada_catalogo(smallint, jsonb, date) to authenticated;
