-- 20261204213807_functions_and_triggers.sql
-- Funciones helper (para RLS), código de viaje, updated_at, inmutabilidad
-- (append-only) y validación de la máquina de estados del viaje.

-- =====================================================================
-- Helpers de autorización (security definer: leen profiles/trips sin RLS)
-- Nota: NO se usa el nombre current_role() porque choca con la función
-- estándar de SQL; se usa el prefijo app_.
-- =====================================================================

create or replace function app_role()
returns user_role
language sql stable security definer set search_path = public
as $$
  select role from profiles where id = auth.uid()
$$;

create or replace function app_client_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select client_id from profiles where id = auth.uid()
$$;

-- ¿El viaje pertenece al conductor actual?
create or replace function app_is_trip_driver(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from trips t
    where t.id = p_trip_id and t.driver_id = auth.uid()
  )
$$;

-- ¿El viaje pertenece al cliente actual?
create or replace function app_is_trip_client(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from trips t
    where t.id = p_trip_id and t.client_id = app_client_id()
  )
$$;

-- =====================================================================
-- updated_at automático
-- =====================================================================

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trips_set_updated_at
  before update on trips
  for each row execute function set_updated_at();

-- =====================================================================
-- Código de viaje autogenerado: V-0001, V-0002, ...
-- =====================================================================

create sequence if not exists trip_code_seq;

create or replace function set_trip_code()
returns trigger
language plpgsql
as $$
begin
  if new.code is null or new.code = '' then
    new.code = 'V-' || lpad(nextval('trip_code_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

create trigger trips_set_code
  before insert on trips
  for each row execute function set_trip_code();

-- =====================================================================
-- Inmutabilidad (append-only): bloquea UPDATE/DELETE
-- =====================================================================

create or replace function prevent_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Tabla append-only: no se permite % en %',
    tg_op, tg_table_name;
end;
$$;

create trigger trip_events_immutable
  before update or delete on trip_events
  for each row execute function prevent_mutation();

create trigger evidence_immutable
  before update or delete on evidence
  for each row execute function prevent_mutation();

create trigger link_accesses_immutable
  before update or delete on link_accesses
  for each row execute function prevent_mutation();

create trigger notification_attempts_immutable
  before update or delete on notification_attempts
  for each row execute function prevent_mutation();

create trigger warehouse_entry_events_immutable
  before update or delete on warehouse_entry_events
  for each row execute function prevent_mutation();

-- =====================================================================
-- Máquina de estados del viaje: valida transiciones y evidencia mínima
-- =====================================================================

-- ¿Existe excepción autorizada para el viaje?
create or replace function trip_has_exception(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from trip_exceptions where trip_id = p_trip_id)
$$;

create or replace function validate_trip_transition()
returns trigger
language plpgsql
as $$
declare
  allowed boolean := false;
begin
  -- Sin cambio de estado, nada que validar
  if new.status = old.status then
    return new;
  end if;

  -- Transiciones permitidas
  allowed := case old.status
    when 'pendiente'  then new.status in ('asignado', 'cancelado')
    when 'asignado'   then new.status in ('aceptado', 'pendiente', 'cancelado')
    when 'aceptado'   then new.status in ('en_origen')
    when 'en_origen'  then new.status in ('en_transito')
    when 'en_transito' then new.status in ('en_destino', 'no_entregado')
    when 'en_destino' then new.status in ('entregado', 'no_entregado')
    when 'entregado'  then new.status in ('cerrado')
    else false
  end;

  if not allowed then
    raise exception 'Transición de viaje no permitida: % -> %',
      old.status, new.status;
  end if;

  -- Evidencia mínima de salida para pasar a en_transito (salvo excepción)
  if new.status = 'en_transito' then
    if not exists (
         select 1 from evidence
         where trip_id = new.id and stage = 'salida'
       )
       and not trip_has_exception(new.id) then
      raise exception 'No se puede marcar en_transito sin evidencia de salida (o excepción autorizada)';
    end if;
  end if;

  -- Evidencia de entrega (documento firmado + firmante) para entregado (salvo excepción)
  if new.status = 'entregado' then
    if not exists (
         select 1 from evidence
         where trip_id = new.id
           and stage = 'entrega'
           and kind = 'documento'
           and signer_name is not null
           and signer_name <> ''
       )
       and not trip_has_exception(new.id) then
      raise exception 'No se puede marcar entregado sin documento firmado y nombre del firmante (o excepción autorizada)';
    end if;
  end if;

  return new;
end;
$$;

create trigger trips_validate_transition
  before update of status on trips
  for each row execute function validate_trip_transition();
