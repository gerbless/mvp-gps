-- Integrity of identity and master data (MVP-24).

-- The triggers below only see new writes: refuse to apply over records that already
-- break the rule, as the constraints further down do on their own.
do $$
begin
  if exists (select 1 from drivers d join profiles p using (id) where p.role <> 'conductor') then
    raise exception 'driver records exist for profiles that are not drivers' using errcode = 'LT301';
  end if;
end $$;

-- A driver record belongs to a driver profile. The profile row is locked so that a role
-- change running at the same time cannot slip between the check and the commit.
create function guard_driver_profile()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  profile_role user_role;
begin
  select role into profile_role from profiles where id = new.id for share;
  if profile_role is distinct from 'conductor' then
    raise exception 'only a driver profile has a driver record' using errcode = 'LT301';
  end if;
  return new;
end;
$$;

create trigger drivers_profile_role
  before insert or update of id on drivers
  for each row execute function guard_driver_profile();

create function guard_driver_role()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.role <> 'conductor' and exists (select 1 from drivers where id = new.id) then
    raise exception 'a profile with a driver record keeps the driver role' using errcode = 'LT302';
  end if;
  return new;
end;
$$;

create trigger profiles_driver_role
  before update of role on profiles
  for each row execute function guard_driver_role();

revoke execute on function guard_driver_profile() from public, anon, authenticated;
revoke execute on function guard_driver_role() from public, anon, authenticated;

alter table clients add constraint clients_name_not_blank check (name ~ '\S');
alter table sites add constraint sites_name_not_blank check (name ~ '\S');

-- One vehicle per plate, however it is written. The plate is stored as typed.
alter table vehicles add constraint vehicles_plate_not_blank check (plate ~ '[[:alnum:]]');
create unique index vehicles_plate_normalized
  on vehicles (upper(regexp_replace(plate, '[^[:alnum:]]', '', 'g')));

alter table sites add constraint sites_coordinates_valid check (
  (lat is null) = (lng is null)
  and lat between -90 and 90
  and lng between -180 and 180
);

-- Deleting a client must not silently take its sites with it.
alter table sites drop constraint sites_client_id_fkey;
alter table sites add constraint sites_client_id_fkey
  foreign key (client_id) references clients (id);
