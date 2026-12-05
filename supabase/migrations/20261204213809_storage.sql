-- 20261204213809_storage.sql
-- Bucket privado de evidencia y sus políticas de acceso.
-- Ruta de objetos sugerida: {trip_id}/{stage}/{uuid}.{ext}
-- (el primer segmento del path es el trip_id, usado para autorizar).

-- Bucket privado (no público)
insert into storage.buckets (id, name, public)
values ('evidence', 'evidence', false)
on conflict (id) do nothing;

-- Helper: trip_id a partir del path del objeto (primer segmento)
create or replace function storage_trip_id(object_name text)
returns uuid
language sql immutable
as $$
  select nullif(split_part(object_name, '/', 1), '')::uuid
$$;

-- Operaciones: lectura total del bucket
create policy evidence_ops_read on storage.objects
  for select using (
    bucket_id = 'evidence' and app_role() = 'operaciones'
  );

-- Cliente: lectura de la evidencia de sus viajes
create policy evidence_cliente_read on storage.objects
  for select using (
    bucket_id = 'evidence'
    and app_role() = 'cliente'
    and app_is_trip_client(storage_trip_id(name))
  );

-- Conductor: lectura de la evidencia de sus viajes
create policy evidence_conductor_read on storage.objects
  for select using (
    bucket_id = 'evidence'
    and app_role() = 'conductor'
    and app_is_trip_driver(storage_trip_id(name))
  );

-- Conductor: subida (insert) a rutas de sus viajes
create policy evidence_conductor_insert on storage.objects
  for insert with check (
    bucket_id = 'evidence'
    and app_role() = 'conductor'
    and app_is_trip_driver(storage_trip_id(name))
  );

-- Nota: el acceso público a la evidencia (enlace de evidencia) NO se da por
-- este bucket. Se resuelve vía Edge Function que valida el token y entrega
-- URLs firmadas temporales. Ver docs/NOTIFICATIONS.md.
