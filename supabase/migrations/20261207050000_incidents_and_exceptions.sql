-- 20261207050000_incidents_and_exceptions.sql
-- MVP-41: incidents and authorized exceptions of a trip.
-- An incident is an append-only record with a reason, signed by the person who files it. An exception
-- frees one rule (salida or entrega) and there is one per trip and rule. Both are written only through
-- register_incident and authorize_exception; the API cannot touch the tables directly.

-- =====================================================================
-- One exception per trip and rule
-- =====================================================================
-- The table is append-only, so the repeated ones are not deleted here: decide by hand which stays.
do $$
begin
  if exists (select 1 from trip_exceptions group by trip_id, rule having count(*) > 1) then
    raise exception 'trip_exceptions has several rows for one trip and rule: decide by hand which one stays (disable trip_exceptions_immutable, delete the others, enable it again), then run this migration again'
      using errcode = 'LT805';
  end if;
end $$;

create unique index trip_exceptions_trip_rule_key on trip_exceptions (trip_id, rule);

-- =====================================================================
-- Incidents: a reason, a retry key and no changes afterwards
-- =====================================================================
alter table incidents add column client_key uuid;

-- A retry of the same call brings the same key and finds the incident already registered. Without a
-- key every call is its own incident.
create unique index incidents_trip_client_key on incidents (trip_id, client_key) where client_key is not null;

-- Not valid: the incidents that already exist are not checked, the new ones are.
alter table incidents
  add constraint incidents_type_present check (type ~ '\S') not valid,
  add constraint incidents_description_present check (description ~ '\S') not valid;

create function guard_incident()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  trip_status_now trip_status;
begin
  if new.type is null or new.type !~ '\S' or new.description is null or new.description !~ '\S' then
    raise exception 'an incident needs a type and a description' using errcode = 'LT803';
  end if;

  select status into trip_status_now from trips where id = new.trip_id;
  if trip_status_now in ('cerrado', 'cancelado', 'rechazado') then
    raise exception 'a % trip takes no more incidents', trip_status_now using errcode = 'LT802';
  end if;

  -- The hour is the server's and, with a session, the author is the person who files it.
  new.created_at := clock_timestamp();
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end;
$$;

revoke execute on function guard_incident() from public, anon, authenticated, service_role;

create trigger incidents_guard
  before insert on incidents
  for each row execute function guard_incident();

create trigger incidents_immutable
  before update or delete on incidents
  for each row execute function prevent_mutation();

-- =====================================================================
-- register_incident
-- =====================================================================
create function register_incident(
  p_trip_id uuid,
  p_type text,
  p_description text,
  p_client_key uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_trip trips%rowtype;
  existing uuid;
  new_id uuid;
begin
  if auth.uid() is null or app_role() is null or app_role() not in ('operaciones', 'conductor') then
    raise exception 'only operations or the driver of the trip register an incident' using errcode = '42501';
  end if;

  select * into current_trip from trips where id = p_trip_id for update;
  -- A driver who does not have the trip finds no trip.
  if not found or (app_role() = 'conductor' and current_trip.driver_id is distinct from auth.uid()) then
    raise exception 'trip not found' using errcode = 'LT801';
  end if;

  if p_client_key is not null then
    select id into existing from incidents where trip_id = p_trip_id and client_key = p_client_key;
    if found then
      return existing;
    end if;
  end if;

  if current_trip.status in ('cerrado', 'cancelado', 'rechazado') then
    raise exception 'a % trip takes no more incidents', current_trip.status using errcode = 'LT802';
  end if;
  if p_type is null or p_type !~ '\S' or p_description is null or p_description !~ '\S' then
    raise exception 'an incident needs a type and a description' using errcode = 'LT803';
  end if;

  insert into incidents (trip_id, type, description, created_by, client_key)
    values (p_trip_id, btrim(p_type, E' \t\r\n'), btrim(p_description, E' \t\r\n'), auth.uid(), p_client_key)
    returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function register_incident(uuid, text, text, uuid) from public, anon;
grant execute on function register_incident(uuid, text, text, uuid) to authenticated;

-- =====================================================================
-- authorize_exception
-- =====================================================================
create function authorize_exception(p_trip_id uuid, p_rule text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_trip trips%rowtype;
  existing uuid;
  new_id uuid;
begin
  if auth.uid() is null or app_role() is distinct from 'operaciones' then
    raise exception 'only operations authorizes an exception' using errcode = '42501';
  end if;

  select * into current_trip from trips where id = p_trip_id for update;
  if not found then
    raise exception 'trip not found' using errcode = 'LT801';
  end if;

  -- The same rule of the same trip is authorized once: the first reason is the one that was signed.
  select id into existing from trip_exceptions where trip_id = p_trip_id and rule = p_rule;
  if found then
    return existing;
  end if;

  if current_trip.status in ('cerrado', 'cancelado', 'rechazado') then
    raise exception 'a % trip takes no more exceptions', current_trip.status using errcode = 'LT802';
  end if;
  if p_rule is null or p_rule not in ('salida', 'entrega') then
    raise exception 'an exception frees salida or entrega' using errcode = 'LT804';
  end if;
  if p_reason is null or p_reason !~ '\S' then
    raise exception 'an exception needs a reason' using errcode = 'LT316';
  end if;

  insert into trip_exceptions (trip_id, rule, reason, authorized_by)
    values (p_trip_id, p_rule, btrim(p_reason, E' \t\r\n'), auth.uid())
    returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function authorize_exception(uuid, text, text) from public, anon;
grant execute on function authorize_exception(uuid, text, text) to authenticated;

-- =====================================================================
-- Only through the functions: the API reads these tables and does not write them
-- =====================================================================
revoke insert, update, delete on incidents, trip_exceptions from anon, authenticated;

drop policy incidents_ops_all on incidents;
drop policy incidents_conductor_insert on incidents;
drop policy trip_exceptions_ops_all on trip_exceptions;

create policy incidents_ops_select on incidents
  for select using (app_role() = 'operaciones');
create policy trip_exceptions_ops_select on trip_exceptions
  for select using (app_role() = 'operaciones');
