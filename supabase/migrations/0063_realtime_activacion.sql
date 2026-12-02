-- Tiempo real para Stock > Activacion de codigos: cambios en el catalogo de Tada y en lo que mueve el stock.
-- (salidas ya estaba publicada). Las politicas de lectura siguen aplicando: cada tienda solo recibe su sede.
alter publication supabase_realtime add table public.tada_catalogo, public.entradas, public.mt, public.conteos;
