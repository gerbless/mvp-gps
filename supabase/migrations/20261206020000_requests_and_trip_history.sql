-- 20261206020000_requests_and_trip_history.sql
-- Request and contact rules, trip assignment history and automatic trip events (MVP-25).

-- ---------------------------------------------------------------------
-- Existing rows must already follow the new rules: nobody decides for them here.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from transport_requests where status = 'rechazada' and (reject_reason is null or reject_reason !~ '\S')) then
    raise exception 'rejected requests exist without a reason' using errcode = 'LT308';
  end if;
  if exists (select 1 from request_contacts where name !~ '\S' or phone !~ '\S') then
    raise exception 'request contacts exist without a name or a phone' using errcode = 'LT308';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Request and contact rules
-- ---------------------------------------------------------------------
alter table transport_requests add constraint transport_requests_reject_reason_required
  check (status <> 'rechazada' or coalesce(reject_reason ~ '\S', false));

alter table request_contacts add constraint request_contacts_name_not_blank check (name ~ '\S');
alter table request_contacts add constraint request_contacts_phone_not_blank check (phone ~ '\S');

-- ---------------------------------------------------------------------
-- Trip assignments: who held each trip, and when
-- ---------------------------------------------------------------------
create table trip_assignments (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references trips (id),
  driver_id   uuid not null references drivers (id),
  vehicle_id  uuid not null references vehicles (id),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references profiles (id),
  released_at timestamptz,
  check (released_at is null or released_at >= assigned_at)
);

create unique index trip_assignments_one_open on trip_assignments (trip_id) where released_at is null;
create index trip_assignments_trip_id_idx on trip_assignments (trip_id);
create index trip_assignments_driver_id_idx on trip_assignments (driver_id);

-- A trip holds an assignment while it has a driver and a vehicle and is on its way to delivery.
insert into trip_assignments (trip_id, driver_id, vehicle_id, assigned_at)
select t.id, t.driver_id, t.vehicle_id, coalesce(t.updated_at, t.created_at)
from trips t
where t.driver_id is not null and t.vehicle_id is not null
  and t.status in ('asignado', 'aceptado', 'en_origen', 'en_transito', 'en_destino');

-- Assignments are written by the trip trigger. The guard only requires that a write comes from
-- inside some trigger (depth 2 or more), so a direct statement is refused and so is any change
-- other than closing an open row.
create function guard_trip_assignment()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if pg_trigger_depth() < 2 or tg_op = 'DELETE' then
    raise exception 'trip assignments are written by the database' using errcode = 'LT309';
  end if;

  if tg_op = 'INSERT' then
    if new.released_at is not null then
      raise exception 'an assignment starts open' using errcode = 'LT309';
    end if;
    new.assigned_at := now();
    new.assigned_by := auth.uid();
    return new;
  end if;

  if old.released_at is not null
     or new.released_at is null
     or (new.id, new.trip_id, new.driver_id, new.vehicle_id, new.assigned_at, new.assigned_by)
        is distinct from
        (old.id, old.trip_id, old.driver_id, old.vehicle_id, old.assigned_at, old.assigned_by)
  then
    raise exception 'assignment history can only be closed' using errcode = 'LT309';
  end if;
  new.released_at := now();
  return new;
end;
$$;

create trigger trip_assignments_guard
  before insert or update or delete on trip_assignments
  for each row execute function guard_trip_assignment();

create function sync_trip_assignment()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  held trip_assignments%rowtype;
  wanted boolean;
  kept boolean := false;
begin
  wanted := new.driver_id is not null and new.vehicle_id is not null
    and new.status in ('asignado', 'aceptado', 'en_origen', 'en_transito', 'en_destino');

  select * into held from trip_assignments where trip_id = new.id and released_at is null for update;
  if found then
    if wanted and (held.driver_id, held.vehicle_id) = (new.driver_id, new.vehicle_id) then
      kept := true;
    else
      update trip_assignments set released_at = now() where id = held.id;
    end if;
  end if;

  if wanted and not kept then
    insert into trip_assignments (trip_id, driver_id, vehicle_id)
      values (new.id, new.driver_id, new.vehicle_id);
  end if;
  return null;
end;
$$;

create trigger trips_sync_assignment
  after insert or update on trips
  for each row execute function sync_trip_assignment();

-- ---------------------------------------------------------------------
-- Trip events: one per status change, written by the database
-- ---------------------------------------------------------------------
-- Trips that predate the trigger start their history at the status they have now.
insert into trip_events (trip_id, from_status, to_status, source, created_at)
select t.id, null, t.status, 'system', coalesce(t.updated_at, t.created_at)
from trips t
where not exists (select 1 from trip_events e where e.trip_id = t.id);

-- A trip whose last event does not end at its current status would be stuck: every later change
-- would be refused. One event bridges the gap.
insert into trip_events (trip_id, from_status, to_status, source)
select t.id, last_event.to_status, t.status, 'system'
from trips t
cross join lateral (
  select e.to_status from trip_events e
  where e.trip_id = t.id order by e.created_at desc, e.id desc limit 1
) last_event
where last_event.to_status <> t.status;

-- An event describes a real transition: it ends at the status the trip has and starts where
-- the last event ended.
create function guard_trip_event()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  trip_status_now trip_status;
  last_status trip_status;
begin
  select status into trip_status_now from trips where id = new.trip_id;
  select to_status into last_status from trip_events
    where trip_id = new.trip_id order by created_at desc, id desc limit 1;

  if new.to_status is distinct from trip_status_now
     or new.from_status is distinct from last_status
     or new.from_status is not distinct from new.to_status then
    raise exception 'a trip event must describe the next real transition' using errcode = 'LT310';
  end if;
  new.created_at := clock_timestamp();
  return new;
end;
$$;

create trigger trip_events_coherent
  before insert on trip_events
  for each row execute function guard_trip_event();

create function record_trip_event()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into trip_events (trip_id, from_status, to_status, actor_id, source)
      values (new.id, null, new.status, auth.uid(), 'system');
  elsif new.status is distinct from old.status then
    insert into trip_events (trip_id, from_status, to_status, actor_id, source)
      values (new.id, old.status, new.status, auth.uid(), 'system');
  end if;
  return null;
end;
$$;

create trigger trips_record_event
  after insert or update on trips
  for each row execute function record_trip_event();

-- ---------------------------------------------------------------------
-- Access: the history is read, never written from the API
-- ---------------------------------------------------------------------
alter table trip_assignments enable row level security;

create policy trip_assignments_ops_select on trip_assignments
  for select using (app_role() = 'operaciones');
create policy trip_assignments_conductor_select on trip_assignments
  for select using (app_role() = 'conductor' and driver_id = auth.uid());

revoke all on trip_assignments from anon;
revoke insert, update, delete, truncate on trip_assignments from authenticated, service_role;

revoke execute on function guard_trip_assignment() from public, anon, authenticated;
revoke execute on function sync_trip_assignment() from public, anon, authenticated;
revoke execute on function guard_trip_event() from public, anon, authenticated;
revoke execute on function record_trip_event() from public, anon, authenticated;
