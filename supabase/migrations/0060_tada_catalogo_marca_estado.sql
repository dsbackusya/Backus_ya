-- Quien y cuando marco el estado de un codigo de Tada (ej. "ya lo apague") desde Stock > Activacion de codigos.
alter table public.tada_catalogo
  add column estado_actualizado_en  timestamptz,
  add column estado_actualizado_por text;
