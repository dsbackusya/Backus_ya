-- Producto obsoleto: ya no se vende. Se separa en su propia seccion y sale de las propuestas.
-- El catalogo es el mismo en las 3 sedes, asi que se marca por descripcion en todas (reversible con restaurar).
alter table public.tada_catalogo
  add column obsoleto     boolean not null default false,
  add column obsoleto_en  timestamptz,
  add column obsoleto_por text;

create or replace function public.marcar_tada_obsoleto(p_sede smallint, p_id bigint, p_obsoleto boolean, p_usuario text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desc text;
  n integer;
begin
  if not public.puede_escribir(p_sede) then
    raise exception 'Sin permiso para escribir en esta sede';
  end if;
  select descripcion into v_desc from public.tada_catalogo where id = p_id and sede_id = p_sede;
  if not found then
    raise exception 'El codigo ya no existe';
  end if;
  update public.tada_catalogo
     set obsoleto     = p_obsoleto,
         obsoleto_en  = case when p_obsoleto then now() else null end,
         obsoleto_por = case when p_obsoleto then p_usuario else null end
   where lower(btrim(descripcion)) = lower(btrim(v_desc));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.marcar_tada_obsoleto(smallint, bigint, boolean, text) from public, anon;
grant  execute on function public.marcar_tada_obsoleto(smallint, bigint, boolean, text) to authenticated;
