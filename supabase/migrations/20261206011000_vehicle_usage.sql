-- Vehicle assignments, one active trip and vehicle usage history (MVP-24).
-- A trip is active from 'aceptado' to 'en_destino'; it is finished once it is
-- 'entregado', 'no_entregado' or 'cerrado'.

-- A closed trip counts as delivered only with proof. Without it, and without a record of
-- a failed delivery, somebody has to decide: the migration does not guess.
do $$
begin
  if exists (
    select 1 from trips t
    where t.status = 'cerrado'
      and not exists (select 1 from trip_events e
                      where e.trip_id = t.id and e.to_status in ('entregado', 'no_entregado'))
      and not exists (select 1 from evidence v where v.trip_id = t.id and v.stage = 'entrega'
                      and v.kind = 'documento' and v.signer_name <> '')
  ) then
    raise exception 'closed trips exist without proof of delivery or of a failed delivery'
      using errcode = 'LT307';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Which vehicles a driver holds, and held
-- ---------------------------------------------------------------------
create table driver_vehicle_assignments (
  id            uuid primary key default gen_random_uuid(),
  driver_id     uuid not null references drivers (id),
  vehicle_id    uuid not null references vehicles (id),
  source        text not null default 'manual' check (source in ('manual', 'viaje')),
  assigned_at   timestamptz not null default now(),
  assigned_by   uuid references profiles (id),
  unassigned_at timestamptz,
  unassigned_by uuid references profiles (id),
  created_at    timestamptz not null default now()
);

create unique index driver_vehicle_assignments_open
  on driver_vehicle_assignments (driver_id, vehicle_id) where unassigned_at is null;
create index driver_vehicle_assignments_driver_idx on driver_vehicle_assignments (driver_id);
create index driver_vehicle_assignments_vehicle_idx on driver_vehicle_assignments (vehicle_id);

-- Keep what the single column said before dropping it.
insert into driver_vehicle_assignments (driver_id, vehicle_id)
select id, assigned_vehicle_id from drivers where assigned_vehicle_id is not null;

-- Trips already under way hold their vehicle too.
insert into driver_vehicle_assignments (driver_id, vehicle_id, source)
select distinct driver_id, vehicle_id, 'viaje' from trips
where driver_id is not null and vehicle_id is not null
  and status in ('pendiente', 'asignado', 'aceptado', 'en_origen', 'en_transito', 'en_destino')
on conflict (driver_id, vehicle_id) where unassigned_at is null do nothing;

drop policy vehicles_conductor_select on vehicles;
alter table drivers drop column assigned_vehicle_id;

create policy vehicles_conductor_select on vehicles
  for select using (
    app_role() = 'conductor'
    and exists (
      select 1 from driver_vehicle_assignments a
      where a.vehicle_id = vehicles.id and a.driver_id = auth.uid() and a.unassigned_at is null
    )
  );

-- The server dates and signs every change. A row is only ever closed.
create function guard_vehicle_assignment()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.unassigned_at is not null or new.unassigned_by is not null then
      raise exception 'an assignment starts open' using errcode = 'LT303';
    end if;
    new.assigned_at := now();
    new.created_at := now();
    new.assigned_by := auth.uid();
    return new;
  end if;

  if tg_op = 'DELETE'
     or old.unassigned_at is not null
     or new.unassigned_at is null
     or (new.id, new.driver_id, new.vehicle_id, new.source, new.assigned_at, new.assigned_by, new.created_at)
        is distinct from
        (old.id, old.driver_id, old.vehicle_id, old.source, old.assigned_at, old.assigned_by, old.created_at)
  then
    raise exception 'assignment history can only be closed' using errcode = 'LT303';
  end if;

  if exists (
    select 1 from trips
    where driver_id = old.driver_id and vehicle_id = old.vehicle_id
      and status in ('pendiente', 'asignado', 'aceptado', 'en_origen', 'en_transito', 'en_destino')
  ) then
    raise exception 'an unfinished trip uses this assignment' using errcode = 'LT304';
  end if;

  new.unassigned_at := now();
  new.unassigned_by := auth.uid();
  return new;
end;
$$;

create trigger driver_vehicle_assignments_guard
  before insert or update or delete on driver_vehicle_assignments
  for each row execute function guard_vehicle_assignment();

-- ---------------------------------------------------------------------
-- Trips: one driver and one vehicle, one active trip each
-- ---------------------------------------------------------------------
alter table trips add constraint trips_assigned_pair check (
  status in ('pendiente', 'cancelado', 'rechazado')
  or (driver_id is not null and vehicle_id is not null)
);

create unique index trips_one_active_per_driver on trips (driver_id)
  where status in ('aceptado', 'en_origen', 'en_transito', 'en_destino');
create unique index trips_one_active_per_vehicle on trips (vehicle_id)
  where status in ('aceptado', 'en_origen', 'en_transito', 'en_destino');

create function guard_trip_pair()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if old.status in ('aceptado', 'en_origen', 'en_transito', 'en_destino', 'entregado', 'no_entregado', 'cerrado')
     and (new.driver_id, new.vehicle_id) is distinct from (old.driver_id, old.vehicle_id) then
    raise exception 'driver and vehicle are fixed once the trip is accepted' using errcode = 'LT305';
  end if;
  return new;
end;
$$;

create trigger trips_fixed_pair
  before update on trips
  for each row execute function guard_trip_pair();

-- Only a delivered trip can be closed: one that was not delivered never counts as delivered.
create function guard_trip_closure()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.status = 'cerrado' then
    if tg_op = 'INSERT' or old.status not in ('entregado', 'cerrado') then
      raise exception 'only a delivered trip can be closed' using errcode = 'LT307';
    end if;
  end if;
  return new;
end;
$$;

create trigger trips_delivered_before_closing
  before insert or update on trips
  for each row execute function guard_trip_closure();

-- ---------------------------------------------------------------------
-- Who actually used each vehicle, and where to
-- ---------------------------------------------------------------------
create table vehicle_usage (
  trip_id             uuid primary key references trips (id),
  request_id          uuid not null references transport_requests (id),
  driver_id           uuid not null references drivers (id),
  vehicle_id          uuid not null references vehicles (id),
  origin_site_id      uuid references sites (id),
  origin_name         text,
  origin_address      text,
  destination_site_id uuid references sites (id),
  destination_name    text,
  destination_address text,
  started_at          timestamptz not null default now(),
  ended_at            timestamptz,
  outcome             trip_status check (outcome in ('entregado', 'no_entregado')),
  created_at          timestamptz not null default now(),
  check ((ended_at is null) = (outcome is null))
);

create index vehicle_usage_vehicle_idx on vehicle_usage (vehicle_id, started_at);
create index vehicle_usage_driver_idx on vehicle_usage (driver_id, started_at);
create index vehicle_usage_request_idx on vehicle_usage (request_id);

create function guard_vehicle_usage()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE'
     or old.ended_at is not null
     or new.ended_at is null
     or to_jsonb(new) - 'ended_at' - 'outcome' is distinct from to_jsonb(old) - 'ended_at' - 'outcome'
  then
    raise exception 'usage history cannot be rewritten' using errcode = 'LT306';
  end if;
  return new;
end;
$$;

create trigger vehicle_usage_guard
  before update or delete on vehicle_usage
  for each row execute function guard_vehicle_usage();

-- Origin and destination are copied, so later edits do not change what happened.
create function open_vehicle_usage(t trips, since timestamptz)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  insert into vehicle_usage (
    trip_id, request_id, driver_id, vehicle_id,
    origin_site_id, origin_name, origin_address,
    destination_site_id, destination_name, destination_address, started_at
  )
  select t.id, r.id, t.driver_id, t.vehicle_id,
         o.id, o.name, coalesce(r.origin_address, o.address),
         d.id, d.name, coalesce(r.destination_address, d.address), since
  from transport_requests r
  left join sites o on o.id = r.origin_site_id
  left join sites d on d.id = r.destination_site_id
  where r.id = t.request_id
  on conflict (trip_id) do nothing
$$;

create function track_trip_vehicle()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
     and (new.status, new.driver_id, new.vehicle_id) is not distinct from (old.status, old.driver_id, old.vehicle_id)
  then
    return null;
  end if;

  -- The trip's vehicle is assigned to its driver when it is not yet. Locking the open
  -- row makes a removal running at the same time wait and then see this trip.
  if new.driver_id is not null and new.vehicle_id is not null
     and new.status in ('pendiente', 'asignado', 'aceptado', 'en_origen', 'en_transito', 'en_destino') then
    loop
      perform 1 from driver_vehicle_assignments
        where driver_id = new.driver_id and vehicle_id = new.vehicle_id and unassigned_at is null
        for share;
      exit when found;
      insert into driver_vehicle_assignments (driver_id, vehicle_id, source)
        values (new.driver_id, new.vehicle_id, 'viaje')
        on conflict (driver_id, vehicle_id) where unassigned_at is null do nothing;
      exit when found;
    end loop;
  end if;

  if new.status in ('aceptado', 'en_origen', 'en_transito', 'en_destino', 'entregado', 'no_entregado') then
    perform open_vehicle_usage(new, now());
  end if;

  if new.status in ('entregado', 'no_entregado') then
    update vehicle_usage
      set ended_at = now(), outcome = new.status
      where trip_id = new.id and ended_at is null;
  end if;

  return null;
end;
$$;

create trigger trips_track_vehicle
  after insert or update on trips
  for each row execute function track_trip_vehicle();

-- Trips accepted before this history existed, dated from their events when there are any.
insert into vehicle_usage (
  trip_id, request_id, driver_id, vehicle_id,
  origin_site_id, origin_name, origin_address,
  destination_site_id, destination_name, destination_address,
  started_at, ended_at, outcome
)
select t.id, r.id, t.driver_id, t.vehicle_id,
       o.id, o.name, coalesce(r.origin_address, o.address),
       d.id, d.name, coalesce(r.destination_address, d.address),
       coalesce((select min(e.created_at) from trip_events e where e.trip_id = t.id and e.to_status = 'aceptado'), t.created_at),
       case when t.status in ('entregado', 'no_entregado', 'cerrado') then
         coalesce((select min(e.created_at) from trip_events e where e.trip_id = t.id and e.to_status in ('entregado', 'no_entregado')), t.updated_at)
       end,
       case
         when t.status = 'no_entregado' or (t.status = 'cerrado' and exists (
           select 1 from trip_events e where e.trip_id = t.id and e.to_status = 'no_entregado'))
           then 'no_entregado'::trip_status
         when t.status in ('entregado', 'cerrado') then 'entregado'
       end
from trips t
join transport_requests r on r.id = t.request_id
left join sites o on o.id = r.origin_site_id
left join sites d on d.id = r.destination_site_id
where t.status in ('aceptado', 'en_origen', 'en_transito', 'en_destino', 'entregado', 'no_entregado', 'cerrado');

-- ---------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------
alter table driver_vehicle_assignments enable row level security;
alter table vehicle_usage enable row level security;

create policy assignments_ops_select on driver_vehicle_assignments
  for select using (app_role() = 'operaciones');
create policy assignments_ops_insert on driver_vehicle_assignments
  for insert with check (app_role() = 'operaciones');
create policy assignments_ops_update on driver_vehicle_assignments
  for update using (app_role() = 'operaciones') with check (app_role() = 'operaciones');
create policy assignments_conductor_select on driver_vehicle_assignments
  for select using (app_role() = 'conductor' and driver_id = auth.uid());

create policy vehicle_usage_ops_select on vehicle_usage
  for select using (app_role() = 'operaciones');
create policy vehicle_usage_conductor_select on vehicle_usage
  for select using (app_role() = 'conductor' and driver_id = auth.uid());

revoke all on driver_vehicle_assignments, vehicle_usage from anon;
revoke delete, truncate on driver_vehicle_assignments from authenticated, service_role;
-- Only the trip trigger writes usage.
revoke insert, update, delete, truncate on vehicle_usage from authenticated, service_role;

revoke execute on function guard_vehicle_assignment() from public, anon, authenticated;
revoke execute on function guard_trip_pair() from public, anon, authenticated;
revoke execute on function guard_trip_closure() from public, anon, authenticated;
revoke execute on function guard_vehicle_usage() from public, anon, authenticated;
revoke execute on function open_vehicle_usage(trips, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function track_trip_vehicle() from public, anon, authenticated;
