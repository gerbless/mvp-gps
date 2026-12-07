-- 20261207030000_trip_transitions.sql
-- Trip transitions through the API (MVP-38).
-- The database already validated the map of statuses and recorded each change, but nobody could
-- make a transition: operations could only update the table, a driver could not write at all, the
-- server did not check who makes each transition, a cancellation kept no reason, and a trip could be
-- marked not delivered without an incident. This adds one map with its responsible role, a guard that
-- applies it to every signed-in person, the reason in the history, and transition_trip().

-- =====================================================================
-- The reason of a transition, in the history
-- =====================================================================
alter table trip_events
  add column reason text,
  add constraint trip_events_reason_not_blank check (reason is null or reason ~ '\S');

create or replace function record_trip_event()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into trip_events (trip_id, from_status, to_status, actor_id, source)
      values (new.id, null, new.status, auth.uid(), 'system');
  elsif new.status is distinct from old.status then
    -- transition_trip() leaves the reason of this transition here, already trimmed; empty means none.
    insert into trip_events (trip_id, from_status, to_status, actor_id, source, reason)
      values (new.id, old.status, new.status, auth.uid(), 'system',
              nullif(current_setting('app.trip_reason', true), ''));
  end if;
  return null;
end;
$$;

-- =====================================================================
-- The map of transitions: who makes each one, and whether it needs a reason
-- =====================================================================
-- One row per allowed transition (TRIP_LIFECYCLE.md); none for any other pair. The validation and
-- the guard of the actor both read it. Assigning (pendiente -> asignado) and refusing
-- (asignado -> pendiente) are here for the guard, but are made by the assignment (MVP-39).
create function trip_transition_rule(p_from trip_status, p_to trip_status)
returns table (actor_role user_role, needs_reason boolean)
language sql immutable
set search_path = public, pg_temp
as $$
  select r.actor_role, r.needs_reason
  from (values
    ('pendiente'::trip_status,  'asignado'::trip_status,     'operaciones'::user_role, false),
    ('pendiente',               'cancelado',                 'operaciones',            true),
    ('asignado',                'aceptado',                  'conductor',              false),
    ('asignado',                'pendiente',                 'conductor',              true),
    ('asignado',                'cancelado',                 'operaciones',            true),
    ('aceptado',                'en_origen',                 'conductor',              false),
    ('en_origen',               'en_transito',               'conductor',              false),
    ('en_transito',             'en_destino',                'conductor',              false),
    ('en_transito',             'no_entregado',              'operaciones',            false),
    ('en_destino',              'entregado',                 'conductor',              false),
    ('en_destino',              'no_entregado',              'operaciones',            false),
    ('entregado',               'cerrado',                   'operaciones',            false)
  ) as r(from_status, to_status, actor_role, needs_reason)
  where r.from_status = p_from and r.to_status = p_to
$$;

revoke execute on function trip_transition_rule(trip_status, trip_status) from public, anon;
grant execute on function trip_transition_rule(trip_status, trip_status) to authenticated, service_role;

-- Whether an exception of the rule is on file. Unlike trip_has_exception, it does not depend on who
-- asks: a driver's transition is freed by the exception Operations authorized. Nobody calls it from
-- the API, so it learns nothing to a driver; only the validation below, which runs as its owner.
create function trip_exception_on_file(p_trip_id uuid, p_rule text)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (select 1 from trip_exceptions where trip_id = p_trip_id and rule = p_rule)
$$;

revoke execute on function trip_exception_on_file(uuid, text) from public, anon, authenticated, service_role;

-- =====================================================================
-- The state machine reads the map; the rest of its rules are as they were
-- =====================================================================
-- It runs as its owner, so the evidence and the exceptions it checks do not depend on what the
-- person who moves the trip can read.
create or replace function validate_trip_transition()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Sin cambio de estado, nada que validar
  if new.status = old.status then
    return new;
  end if;

  if not exists (select 1 from trip_transition_rule(old.status, new.status)) then
    raise exception 'Transición de viaje no permitida: % -> %',
      old.status, new.status;
  end if;

  -- Evidencia mínima de salida para pasar a en_transito (salvo excepción de salida)
  if new.status = 'en_transito' then
    if not departure_evidence_complete(new.id)
       and not trip_exception_on_file(new.id, 'salida') then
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
       and not trip_exception_on_file(new.id, 'entrega') then
      raise exception 'No se puede marcar entregado sin documento firmado y nombre del firmante ni una excepción de entrega autorizada';
    end if;
  end if;

  return new;
end;
$$;

-- =====================================================================
-- Who makes the transition: every signed-in person, by update or by function
-- =====================================================================
-- With no person (the database owner, the service role) nothing here applies: only the map does.
create function guard_trip_transition_actor()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  person uuid := auth.uid();
  rule_row record;
  given text := coalesce(current_setting('app.trip_reason', true), '');
begin
  if new.status is not distinct from old.status or person is null then
    return new;
  end if;

  select * into rule_row from trip_transition_rule(old.status, new.status);
  if not found then
    return new; -- validate_trip_transition refuses it with its own error
  end if;

  if app_role() is distinct from rule_row.actor_role then
    raise exception 'only % can move a trip from % to %', rule_row.actor_role, old.status, new.status
      using errcode = '42501';
  end if;

  if rule_row.actor_role = 'conductor' and old.driver_id is distinct from person then
    raise exception 'a driver moves only the trips assigned to them' using errcode = '42501';
  end if;

  if rule_row.needs_reason and given !~ '\S' then
    raise exception 'moving a trip from % to % needs a reason', old.status, new.status using errcode = 'LT603';
  end if;

  if new.status = 'no_entregado'
     and not exists (select 1 from incidents where trip_id = new.id) then
    raise exception 'a trip is marked no_entregado only with an incident registered' using errcode = 'LT604';
  end if;

  return new;
end;
$$;

-- It runs before validate_trip_transition (triggers fire in name order), so a person who may not
-- make a transition hears that first.
create trigger trips_actor_guard
  before update of status on trips
  for each row execute function guard_trip_transition_actor();

-- =====================================================================
-- transition_trip: the API
-- =====================================================================
-- It locks the trip, answers a retry with the status it already has, and leaves the reason for the
-- history. It does not decide who may make the transition: the guard above does, with the session
-- of the person, so an update of the table by hand faces the same rules. It is security definer
-- because a driver has no update on trips (and must not: they could change the vehicle).
create function transition_trip(p_trip_id uuid, p_to trip_status, p_reason text default null)
returns trip_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  person uuid := auth.uid();
  person_role user_role;
  current_trip trips;
  clean_reason text;
begin
  if person is null then
    raise exception 'sign in to move a trip' using errcode = '42501';
  end if;
  person_role := app_role();
  if person_role is null then
    raise exception 'your user has no profile' using errcode = '42501';
  end if;

  select * into current_trip from trips where id = p_trip_id for update;
  if not found then
    raise exception 'the trip does not exist' using errcode = 'LT601';
  end if;

  -- Whoever cannot see the trip learns nothing of it, not even its status.
  if not (person_role = 'operaciones'
          or (person_role = 'conductor' and current_trip.driver_id = person)
          or (person_role = 'cliente' and current_trip.client_id = app_client_id())) then
    raise exception 'you cannot move this trip' using errcode = '42501';
  end if;

  if current_trip.status = p_to then
    return current_trip.status;
  end if;

  if p_to = 'asignado' or (current_trip.status = 'asignado' and p_to = 'pendiente') then
    raise exception 'assigning and refusing a trip go through the assignment, not here' using errcode = 'LT602';
  end if;

  clean_reason := case when p_reason ~ '\S'
    then regexp_replace(p_reason, '^\s+|\s+$', '', 'g') else '' end;
  perform set_config('app.trip_reason', clean_reason, true);
  update trips set status = p_to where id = p_trip_id;
  perform set_config('app.trip_reason', '', true);

  return p_to;
end;
$$;

revoke execute on function transition_trip(uuid, trip_status, text) from public, anon;
grant execute on function transition_trip(uuid, trip_status, text) to authenticated;
