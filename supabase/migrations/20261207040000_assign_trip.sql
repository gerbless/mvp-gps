-- 20261207040000_assign_trip.sql
-- Driver and vehicle assignment (MVP-39).
-- Operations assigned a trip by updating the table, and nothing checked the resources: an inactive
-- driver or vehicle, or a profile that is not a driver, could be assigned. This adds the guard that
-- holds every assignment to active resources, and assign_trip(), which assigns in one operation.

-- =====================================================================
-- The resources of a trip must be active
-- =====================================================================
-- It looks only at what changes: a new trip with a pair, a new driver or vehicle, or a trip that
-- becomes assigned. A trip whose resource was deactivated later keeps its course while its pair
-- does not change.
create function guard_trip_resources()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.driver_id is not null and (
       tg_op = 'INSERT'
       or new.driver_id is distinct from old.driver_id
       or (new.status = 'asignado' and old.status is distinct from 'asignado')
     )
     and not exists (
       select 1 from profiles p join drivers d on d.id = p.id
       where p.id = new.driver_id and p.role = 'conductor' and p.active
     ) then
    raise exception 'the driver of a trip must be an active driver' using errcode = 'LT703';
  end if;

  if new.vehicle_id is not null and (
       tg_op = 'INSERT'
       or new.vehicle_id is distinct from old.vehicle_id
       or (new.status = 'asignado' and old.status is distinct from 'asignado')
     )
     and not exists (select 1 from vehicles v where v.id = new.vehicle_id and v.active) then
    raise exception 'the vehicle of a trip must be active' using errcode = 'LT704';
  end if;

  return new;
end;
$$;

revoke execute on function guard_trip_resources() from public, anon, authenticated, service_role;

create trigger trips_resources_guard
  before insert or update of driver_id, vehicle_id, status on trips
  for each row execute function guard_trip_resources();

-- =====================================================================
-- assign_trip: the API
-- =====================================================================
-- Only operations. It locks the trip, takes a pending or an assigned one (the pair can change
-- until the driver accepts), answers a retry with the status it already has, and leaves the
-- resources to the guard above. It is security definer because the update of the pair and the
-- status is made as the owner, with the session of the person still deciding who may do it.
create function assign_trip(p_trip_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns trip_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_trip trips;
begin
  if auth.uid() is null or app_role() is distinct from 'operaciones' then
    raise exception 'only operations assigns a trip' using errcode = '42501';
  end if;

  select * into current_trip from trips where id = p_trip_id for update;
  if not found then
    raise exception 'the trip does not exist' using errcode = 'LT701';
  end if;

  if current_trip.status not in ('pendiente', 'asignado') then
    raise exception 'a % trip cannot be assigned', current_trip.status using errcode = 'LT702';
  end if;

  if current_trip.status = 'asignado'
     and (current_trip.driver_id, current_trip.vehicle_id) is not distinct from (p_driver_id, p_vehicle_id) then
    return current_trip.status;
  end if;

  if p_driver_id is null or not exists (
       select 1 from profiles p join drivers d on d.id = p.id
       where p.id = p_driver_id and p.role = 'conductor' and p.active
     ) then
    raise exception 'the driver must be an active driver' using errcode = 'LT703';
  end if;

  if p_vehicle_id is null or not exists (select 1 from vehicles v where v.id = p_vehicle_id and v.active) then
    raise exception 'the vehicle must be active' using errcode = 'LT704';
  end if;

  update trips set driver_id = p_driver_id, vehicle_id = p_vehicle_id, status = 'asignado'
  where id = p_trip_id;

  return 'asignado';
end;
$$;

revoke execute on function assign_trip(uuid, uuid, uuid) from public, anon;
grant execute on function assign_trip(uuid, uuid, uuid) to authenticated;
