-- 20261206060000_trip_rules.sql
-- Server rules of the trip (MVP-29).
-- Closes the gaps found auditing them: a trip could be inserted already in en_transito (the state
-- machine only watched updates), one departure photo counted as the minimum evidence, an exception
-- accepted a blank reason or any author, could be erased, and freed every rule at once, and nothing
-- identified a creation attempt, so a retry made a second trip.

-- =====================================================================
-- Precheck: an existing exception has no rule to name
-- =====================================================================
do $$
begin
  if exists (select 1 from trip_exceptions) then
    raise exception 'trip_exceptions has rows: decide by hand which rule each one frees (salida or entrega), add the column and fill it, then run this migration again'
      using errcode = 'LT316';
  end if;
end $$;

-- =====================================================================
-- Exceptions: one rule each, a real reason, a real author, no history rewrite
-- =====================================================================
alter table trip_exceptions
  add column rule text not null,
  add constraint trip_exceptions_rule_known check (rule in ('salida', 'entrega'));

-- Whether the trip has an exception for the rule. Only operations and the server learn it; the
-- server is the database role in use (service role, or direct SQL), never missing token claims.
create function trip_has_exception(p_trip_id uuid, p_rule text)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select (current_setting('role') in ('service_role', 'postgres', 'none')
      or coalesce(app_role() = 'operaciones', false))
    and exists (select 1 from trip_exceptions where trip_id = p_trip_id and rule = p_rule)
$$;

revoke execute on function trip_has_exception(uuid, text) from public, anon;
grant execute on function trip_has_exception(uuid, text) to authenticated, service_role;

create function guard_trip_exception()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reason !~ '\S' then
    raise exception 'an exception needs a reason' using errcode = 'LT316';
  end if;

  if not exists (
    select 1 from profiles p where p.id = new.authorized_by and p.role = 'operaciones' and p.active
  ) then
    raise exception 'an exception is authorized by an active operations profile' using errcode = 'LT316';
  end if;

  -- With a session, a person authorizes in their own name. The server has no person to compare.
  if current_setting('role') = 'authenticated' and new.authorized_by is distinct from auth.uid() then
    raise exception 'an exception is authorized in the name of the person who creates it' using errcode = 'LT316';
  end if;

  new.created_at := clock_timestamp();
  return new;
end;
$$;

create trigger trip_exceptions_guard
  before insert on trip_exceptions
  for each row execute function guard_trip_exception();

create trigger trip_exceptions_immutable
  before update or delete on trip_exceptions
  for each row execute function prevent_mutation();

-- =====================================================================
-- Departure evidence: the minimum the documentation asks for, in one place
-- =====================================================================
-- Four photos, the dispatch document and the 360 video. The kind of photo (front, back, sides) is
-- not stored, so the minimum counts them; the thresholds live only here.
create function departure_evidence_complete(p_trip_id uuid)
returns boolean
language sql stable set search_path = public, pg_temp
as $$
  select count(*) filter (where kind = 'foto') >= 4
     and count(*) filter (where kind = 'documento') >= 1
     and count(*) filter (where kind = 'video') >= 1
  from evidence
  where trip_id = p_trip_id and stage = 'salida'
$$;

revoke execute on function departure_evidence_complete(uuid) from public, anon;
grant execute on function departure_evidence_complete(uuid) to authenticated, service_role;

-- The state machine, with the departure minimum and the exceptions of its own rule.
create or replace function validate_trip_transition()
returns trigger
language plpgsql
set search_path = public, pg_temp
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

  -- Evidencia mínima de salida para pasar a en_transito (salvo excepción de salida)
  if new.status = 'en_transito' then
    if not departure_evidence_complete(new.id)
       and not trip_has_exception(new.id, 'salida') then
      raise exception 'No se puede marcar en_transito sin la evidencia mínima de salida (4 fotos, documento y video) ni una excepción de salida autorizada';
    end if;
  end if;

  -- Evidencia de entrega (documento firmado + firmante) para entregado (salvo excepción de entrega)
  if new.status = 'entregado' then
    if not exists (
         select 1 from evidence
         where trip_id = new.id
           and stage = 'entrega'
           and kind = 'documento'
           and signer_name is not null
           and signer_name <> ''
       )
       and not trip_has_exception(new.id, 'entrega') then
      raise exception 'No se puede marcar entregado sin documento firmado y nombre del firmante ni una excepción de entrega autorizada';
    end if;
  end if;

  return new;
end;
$$;

-- Nothing calls the one-argument version any more.
drop function trip_has_exception(uuid);

-- =====================================================================
-- Trips: born pendiente, and one creation attempt makes one trip
-- =====================================================================
alter table trips
  add column creation_key text,
  add constraint trips_creation_key_not_blank check (creation_key is null or creation_key ~ '\S');

-- The creator sends the same key in every attempt; a repeated key means the trip already exists.
create unique index trips_creation_key on trips (creation_key) where creation_key is not null;

create function guard_trip_creation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    -- The state machine only watches updates, so the people and services that reach the database
    -- through the API start a trip at its first state. The database owner (migrations, SQL editor,
    -- test data) is not restricted.
    if current_setting('role') in ('authenticated', 'anon', 'service_role') and new.status <> 'pendiente' then
      raise exception 'a trip is created pendiente, not %', new.status using errcode = 'LT316';
    end if;
    return new;
  end if;

  if old.creation_key is not null and new.creation_key is distinct from old.creation_key then
    raise exception 'the creation key of a trip does not change' using errcode = 'LT316';
  end if;
  return new;
end;
$$;

create trigger trips_creation_guard
  before insert or update on trips
  for each row execute function guard_trip_creation();

-- Trigger functions are not part of the API.
revoke execute on function guard_trip_creation() from public, anon, authenticated, service_role;
revoke execute on function guard_trip_exception() from public, anon, authenticated, service_role;
