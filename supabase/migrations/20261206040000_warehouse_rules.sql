-- 20261206040000_warehouse_rules.sql
-- MVP-27: coherent warehouse entries, one dispatch per load and history written by the database.
-- Error codes: LT314 existing data breaks a rule, LT315 warehouse rule.

-- =====================================================================
-- Existing data must already follow the rules; nothing is rewritten.
-- =====================================================================
do $$
begin
  if exists (
    select 1 from warehouse_entries
    where (source = 'viaje') <> (trip_id is not null)
       or owner_name !~ '\S'
       or (owner_rut is not null and owner_rut !~ '\S')
       or threshold_days <= 0
  ) then
    raise exception 'warehouse entries exist with an invalid origin, owner or threshold' using errcode = 'LT314';
  end if;
  if exists (
    select 1 from warehouse_entries
    where trip_id is not null
    group by trip_id having count(*) > 1
  ) then
    raise exception 'a trip entered the warehouse more than once' using errcode = 'LT314';
  end if;
  if exists (
    select 1 from warehouse_entries e join trips t on t.id = e.trip_id
    where t.status not in ('entregado', 'cerrado')
  ) then
    raise exception 'a warehouse entry comes from a trip that was not delivered' using errcode = 'LT314';
  end if;
  if exists (select 1 from warehouse_dispatches group by entry_id having count(*) > 1) then
    raise exception 'a warehouse load was dispatched more than once' using errcode = 'LT314';
  end if;
  if exists (
    select 1 from warehouse_dispatches d join warehouse_entries e on e.id = d.entry_id
    where e.trip_id = d.dispatch_trip_id
  ) then
    raise exception 'a warehouse load was dispatched on its own origin trip' using errcode = 'LT314';
  end if;
  if exists (
    select 1 from warehouse_entries e
    where (e.status = 'despachado')
      <> exists (select 1 from warehouse_dispatches d where d.entry_id = e.id)
  ) then
    raise exception 'warehouse entries exist whose status does not match their dispatch' using errcode = 'LT314';
  end if;
  if exists (
    select 1 from warehouse_entry_events
    where type not in ('ingreso', 'alerta', 'despachado', 'resuelto')
  ) then
    raise exception 'warehouse events exist with an unknown type' using errcode = 'LT314';
  end if;
end $$;

-- =====================================================================
-- Entries: origin matches the trip, valid owner and threshold, one entry per trip
-- =====================================================================
alter table warehouse_entries
  add constraint warehouse_entries_source_matches_trip check ((source = 'viaje') = (trip_id is not null)),
  add constraint warehouse_entries_owner_not_blank check (owner_name ~ '\S'),
  add constraint warehouse_entries_owner_rut_not_blank check (owner_rut is null or owner_rut ~ '\S'),
  add constraint warehouse_entries_threshold_positive check (threshold_days > 0);

create unique index warehouse_entries_trip_once on warehouse_entries (trip_id) where trip_id is not null;

-- =====================================================================
-- Dispatches: one per load. The unique index replaces the plain one on the same column.
-- =====================================================================
create unique index warehouse_dispatches_entry_once on warehouse_dispatches (entry_id);
drop index warehouse_dispatches_entry_id_idx;

create trigger warehouse_dispatches_immutable
  before update or delete on warehouse_dispatches
  for each row execute function prevent_mutation();

-- =====================================================================
-- Events: the database writes the status events; the type is one of four
-- =====================================================================
alter table warehouse_entry_events
  add constraint warehouse_entry_events_type_allowed check (type in ('ingreso', 'alerta', 'despachado', 'resuelto'));

-- ---------------------------------------------------------------------
-- Entry guard: server dates, born in stock, delivered trip, fixed origin,
-- final statuses, never deleted. Dispatched is set only by the dispatch trigger.
-- ---------------------------------------------------------------------
create function guard_warehouse_entry()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  trip_state trip_status;
begin
  if tg_op = 'DELETE' then
    raise exception 'a warehouse entry is never deleted' using errcode = 'LT315';
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'en_stock' then
      raise exception 'a warehouse entry is born in stock' using errcode = 'LT315';
    end if;
    new.entered_at := clock_timestamp();
    new.created_at := clock_timestamp();
    if new.source = 'viaje' and new.trip_id is not null then
      select status into trip_state from trips where id = new.trip_id;
      if trip_state is null or trip_state not in ('entregado', 'cerrado') then
        raise exception 'only a delivered trip can enter the warehouse' using errcode = 'LT315';
      end if;
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.source is distinct from old.source
     or new.trip_id is distinct from old.trip_id
     or new.entered_at is distinct from old.entered_at
     or new.created_at is distinct from old.created_at then
    raise exception 'the origin, the trip and the dates of a warehouse entry do not change' using errcode = 'LT315';
  end if;

  if new.status is distinct from old.status then
    if old.status <> 'en_stock' then
      raise exception 'a dispatched or resolved warehouse entry keeps its status' using errcode = 'LT315';
    end if;
    if new.status = 'despachado' and pg_trigger_depth() < 2 then
      raise exception 'a warehouse entry is dispatched by creating its dispatch' using errcode = 'LT315';
    end if;
  end if;
  return new;
end $$;

create trigger warehouse_entries_guard
  before insert or update or delete on warehouse_entries
  for each row execute function guard_warehouse_entry();

-- ---------------------------------------------------------------------
-- Entry history: the database records entry, dispatched and resolved.
-- ---------------------------------------------------------------------
create function record_warehouse_entry_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into warehouse_entry_events (entry_id, type) values (new.id, 'ingreso');
  elsif new.status is distinct from old.status then
    insert into warehouse_entry_events (entry_id, type) values (new.id, new.status::text);
  end if;
  return null;
end $$;

create trigger warehouse_entries_record_event
  after insert or update on warehouse_entries
  for each row execute function record_warehouse_entry_event();

-- ---------------------------------------------------------------------
-- Event guard: server date; status events only from another trigger;
-- an alert only while the load is in stock.
-- ---------------------------------------------------------------------
create function guard_warehouse_entry_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry_state warehouse_status;
begin
  new.created_at := clock_timestamp();
  if new.type in ('ingreso', 'despachado', 'resuelto') and pg_trigger_depth() < 2 then
    raise exception 'warehouse status events are written by the database' using errcode = 'LT315';
  end if;
  if new.type = 'alerta' then
    select status into entry_state from warehouse_entries where id = new.entry_id for share;
    if entry_state is not null and entry_state <> 'en_stock' then
      raise exception 'an alert applies only to a load in stock' using errcode = 'LT315';
    end if;
  end if;
  return new;
end $$;

create trigger warehouse_entry_events_guard
  before insert on warehouse_entry_events
  for each row execute function guard_warehouse_entry_event();

-- ---------------------------------------------------------------------
-- Dispatch guard: the load is locked so two dispatches, or a dispatch and a
-- resolution, serialize. Only a load in stock, on a trip other than its origin
-- and that is not cancelled or rejected. A trip cancelled later keeps its dispatch.
-- ---------------------------------------------------------------------
create function guard_warehouse_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry_state warehouse_status;
  origin_trip uuid;
  exit_state trip_status;
begin
  new.created_at := clock_timestamp();
  select status, trip_id into entry_state, origin_trip
  from warehouse_entries where id = new.entry_id for update;
  if entry_state is null then
    return new;
  end if;
  if entry_state <> 'en_stock' then
    raise exception 'only a load in stock can be dispatched' using errcode = 'LT315';
  end if;
  if origin_trip is not null and origin_trip = new.dispatch_trip_id then
    raise exception 'a load cannot be dispatched on its origin trip' using errcode = 'LT315';
  end if;
  select status into exit_state from trips where id = new.dispatch_trip_id;
  if exit_state in ('cancelado', 'rechazado') then
    raise exception 'a load cannot be dispatched on a cancelled or rejected trip' using errcode = 'LT315';
  end if;
  return new;
end $$;

create trigger warehouse_dispatches_guard
  before insert on warehouse_dispatches
  for each row execute function guard_warehouse_dispatch();

create function mark_warehouse_entry_dispatched()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update warehouse_entries set status = 'despachado' where id = new.entry_id;
  return null;
end $$;

create trigger warehouse_dispatches_mark_entry
  after insert on warehouse_dispatches
  for each row execute function mark_warehouse_entry_dispatched();

revoke execute on function guard_warehouse_entry() from public, anon, authenticated, service_role;
revoke execute on function record_warehouse_entry_event() from public, anon, authenticated, service_role;
revoke execute on function guard_warehouse_entry_event() from public, anon, authenticated, service_role;
revoke execute on function guard_warehouse_dispatch() from public, anon, authenticated, service_role;
revoke execute on function mark_warehouse_entry_dispatched() from public, anon, authenticated, service_role;
