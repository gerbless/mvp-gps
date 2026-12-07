-- Assigning a driver and a vehicle to a trip (MVP-39). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Runs a statement that returns text as a signed-in person (or anonymous when sub is null).
create function pg_temp.call_as(who text, sub text, stmt text) returns text language plpgsql as $$
declare result text;
begin
  perform set_config('request.jwt.claims',
    case when sub is null then json_build_object('role', who)::text
         else json_build_object('sub', sub, 'role', who)::text end, true);
  execute 'set local role ' || who;
  begin
    execute stmt into result;
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    raise;
  end;
  execute 'reset role';
  -- The claims belong to this call: the next statement, as the owner, has no person.
  perform set_config('request.jwt.claims', '', true);
  return result;
end $$;

-- Fails unless the statement is refused with the expected code.
create function pg_temp.refused_as(who text, sub text, stmt text, expected text) returns void language plpgsql as $$
begin
  begin
    perform pg_temp.call_as(who, sub, stmt);
  exception when others then
    assert sqlstate = expected,
      format('FAIL: %s raised %s (%s), expected %s', stmt, sqlstate, sqlerrm, expected);
    return;
  end;
  raise exception 'FAIL: accepted as %: %', who, stmt;
end $$;

-- People: 1 operations, 4 a client of the trips' organization.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000004101'), ('00000000-0000-0000-0000-000000004104');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000041c1', 'Assign Org', '70000021-4');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000004101', 'Ops', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000004104', 'Client', null, 'cliente', '00000000-0000-0000-0000-0000000041c1');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000041b1', '00000000-0000-0000-0000-0000000041c1',
   '00000000-0000-0000-0000-000000004101', now(), 'Carga');

create function pg_temp.uid(kind text, n int) returns uuid language sql immutable as $$
  select (case kind when 'd' then '00000000-0000-0000-0000-00004100d'
                    when 'a' then '00000000-0000-0000-0000-00004100a'
                    else '00000000-0000-0000-0000-00004100e' end || lpad(n::text, 3, '0'))::uuid
$$;
create function pg_temp.ops() returns text language sql as $$ select '00000000-0000-0000-0000-000000004101' $$;
create function pg_temp.client() returns text language sql as $$ select '00000000-0000-0000-0000-000000004104' $$;

-- A driver (profile and driver row) and a vehicle, active unless said otherwise.
create function pg_temp.driver(n int, is_active boolean default true) returns uuid language plpgsql as $$
declare d uuid := pg_temp.uid('d', n);
begin
  insert into auth.users (id) values (d);
  insert into profiles (id, full_name, phone, role, active)
    values (d, 'Driver ' || n, '+569' || lpad((41000000 + n)::text, 8, '0'), 'conductor', is_active);
  insert into drivers (id) values (d);
  return d;
end $$;
create function pg_temp.vehicle(n int, is_active boolean default true) returns uuid language plpgsql as $$
declare v uuid := pg_temp.uid('a', n);
begin
  insert into vehicles (id, plate, active) values (v, 'T41' || lpad(n::text, 3, '0'), is_active);
  return v;
end $$;
-- A pending trip without resources.
create function pg_temp.trip(n int) returns uuid language plpgsql as $$
declare t uuid := pg_temp.uid('e', n);
begin
  insert into trips (id, request_id, client_id)
    values (t, '00000000-0000-0000-0000-0000000041b1', '00000000-0000-0000-0000-0000000041c1');
  return t;
end $$;

create function pg_temp.st(t uuid) returns text language sql as $$ select status::text from trips where id = t $$;
create function pg_temp.ev(t uuid) returns int language sql as $$ select count(*)::int from trip_events where trip_id = t $$;
create function pg_temp.open_count(t uuid) returns int language sql as $$
  select count(*)::int from trip_assignments where trip_id = t and released_at is null $$;
create function pg_temp.total(t uuid) returns int language sql as $$
  select count(*)::int from trip_assignments where trip_id = t $$;

-- The call under test, as a person.
create function pg_temp.assign(sub text, t uuid, d uuid, v uuid) returns text language sql as $$
  select pg_temp.call_as('authenticated', sub, format('select assign_trip(%L, %L, %L)', t, d, v))
$$;
-- A refusal that must also leave the trip and its history as they were.
create function pg_temp.denied(sub text, t uuid, d uuid, v uuid, code text) returns void language plpgsql as $$
declare before_status text := pg_temp.st(t); before_events int := pg_temp.ev(t); before_total int := pg_temp.total(t);
        before_pair text := (select driver_id || '/' || vehicle_id from trips where id = t);
begin
  perform pg_temp.refused_as('authenticated', sub, format('select assign_trip(%L, %L, %L)', t, d, v), code);
  assert pg_temp.st(t) = before_status, 'FAIL: a refused assignment changed the status';
  assert pg_temp.ev(t) = before_events, 'FAIL: a refused assignment left an event';
  assert pg_temp.total(t) = before_total, 'FAIL: a refused assignment left an assignment';
  assert (select driver_id || '/' || vehicle_id from trips where id = t) is not distinct from before_pair,
    'FAIL: a refused assignment changed the pair';
end $$;

-- =====================================================================
-- Assigning
-- =====================================================================
\echo 'operations assigns a pending trip: it becomes assigned with one event and one open assignment'
do $$
declare t uuid := pg_temp.trip(1); d uuid := pg_temp.driver(1); v uuid := pg_temp.vehicle(1);
begin
  assert pg_temp.assign(pg_temp.ops(), t, d, v) = 'asignado', 'FAIL: not assigned';
  assert pg_temp.st(t) = 'asignado', 'FAIL: the trip is not asignado';
  assert (select driver_id = d and vehicle_id = v from trips where id = t), 'FAIL: the pair is not the one asked';
  assert (select count(*) from trip_events where trip_id = t and from_status = 'pendiente' and to_status = 'asignado'
          and actor_id = '00000000-0000-0000-0000-000000004101') = 1, 'FAIL: the event of the assignment';
  assert pg_temp.open_count(t) = 1 and pg_temp.total(t) = 1, 'FAIL: one open assignment';
end $$;

\echo 'the assigned driver sees the trip and another driver does not'
do $$
declare t uuid := pg_temp.trip(2); d uuid := pg_temp.driver(2); other uuid := pg_temp.driver(3); v uuid := pg_temp.vehicle(2);
  see text := $q$select count(*)::text from trips where id = %L$q$;
begin
  assert pg_temp.call_as('authenticated', d::text, format(see, t)) = '0', 'FAIL: the driver sees a pending trip';
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  assert pg_temp.call_as('authenticated', d::text, format(see, t)) = '1', 'FAIL: the assigned driver does not see it';
  assert pg_temp.call_as('authenticated', other::text, format(see, t)) = '0', 'FAIL: another driver sees it';
end $$;

\echo 'whoever is not operations cannot assign'
do $$
declare t uuid := pg_temp.trip(4); d uuid := pg_temp.driver(4); v uuid := pg_temp.vehicle(4);
begin
  perform pg_temp.denied(d::text, t, d, v, '42501');
  perform pg_temp.denied(pg_temp.client(), t, d, v, '42501');
  perform pg_temp.refused_as('anon', null, format('select assign_trip(%L, %L, %L)', t, d, v), '42501');
  perform pg_temp.refused_as('authenticated', null, format('select assign_trip(%L, %L, %L)', t, d, v), '42501');
  assert pg_temp.st(t) = 'pendiente', 'FAIL: the trip moved';
end $$;

\echo 'a trip that does not exist is not found'
do $$
declare d uuid := pg_temp.driver(5); v uuid := pg_temp.vehicle(5);
begin
  perform pg_temp.refused_as('authenticated', pg_temp.ops(),
    format('select assign_trip(%L, %L, %L)', gen_random_uuid(), d, v), 'LT701');
end $$;

\echo 'only pending and assigned trips can be assigned'
do $$
declare
  d uuid := pg_temp.driver(6); v uuid := pg_temp.vehicle(6);
  accepted uuid := pg_temp.trip(6); cancelled uuid := pg_temp.trip(7);
begin
  update trips set driver_id = d, vehicle_id = v, status = 'asignado' where id = accepted;
  update trips set status = 'aceptado' where id = accepted;
  update trips set status = 'cancelado' where id = cancelled;
  perform pg_temp.denied(pg_temp.ops(), accepted, d, v, 'LT702');
  perform pg_temp.denied(pg_temp.ops(), accepted, pg_temp.driver(7), pg_temp.vehicle(7), 'LT702');
  perform pg_temp.denied(pg_temp.ops(), cancelled, pg_temp.driver(8), pg_temp.vehicle(8), 'LT702');
end $$;

-- =====================================================================
-- Resources
-- =====================================================================
\echo 'an inactive driver, a profile that is not a driver and a missing driver are refused'
do $$
declare t uuid := pg_temp.trip(9); v uuid := pg_temp.vehicle(9); off uuid := pg_temp.driver(9, false);
begin
  perform pg_temp.denied(pg_temp.ops(), t, off, v, 'LT703');
  perform pg_temp.denied(pg_temp.ops(), t, '00000000-0000-0000-0000-000000004101', v, 'LT703');
  perform pg_temp.denied(pg_temp.ops(), t, '00000000-0000-0000-0000-000000004104', v, 'LT703');
  perform pg_temp.denied(pg_temp.ops(), t, gen_random_uuid(), v, 'LT703');
end $$;

\echo 'an inactive vehicle and a missing vehicle are refused'
do $$
declare t uuid := pg_temp.trip(10); d uuid := pg_temp.driver(10); off uuid := pg_temp.vehicle(10, false);
begin
  perform pg_temp.denied(pg_temp.ops(), t, d, off, 'LT704');
  perform pg_temp.denied(pg_temp.ops(), t, d, gen_random_uuid(), 'LT704');
end $$;

\echo 'a null driver or vehicle is refused'
do $$
declare t uuid := pg_temp.trip(11); d uuid := pg_temp.driver(11); v uuid := pg_temp.vehicle(11);
begin
  perform pg_temp.denied(pg_temp.ops(), t, null, v, 'LT703');
  perform pg_temp.denied(pg_temp.ops(), t, d, null, 'LT704');
end $$;

\echo 'updating the table by hand faces the same rules'
do $$
declare
  t uuid := pg_temp.trip(12); d uuid := pg_temp.driver(12); v uuid := pg_temp.vehicle(12);
  off_driver uuid := pg_temp.driver(13, false); off_vehicle uuid := pg_temp.vehicle(13, false);
  sql text := $q$with u as (update trips set driver_id = %L, vehicle_id = %L, status = 'asignado' where id = %L returning 1) select count(*)::text from u$q$;
begin
  perform pg_temp.refused_as('authenticated', pg_temp.ops(), format(sql, off_driver, v, t), 'LT703');
  perform pg_temp.refused_as('authenticated', pg_temp.ops(), format(sql, d, off_vehicle, t), 'LT704');
  -- the owner of the database is held to it too: it is integrity, not permission
  begin
    update trips set driver_id = off_driver, vehicle_id = v, status = 'asignado' where id = t;
    raise exception 'FAIL: the owner assigned an inactive driver';
  exception when others then
    assert sqlstate = 'LT703', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
  assert pg_temp.st(t) = 'pendiente', 'FAIL: a refused update moved the trip';
  assert pg_temp.call_as('authenticated', pg_temp.ops(), format(sql, d, v, t)) = '1', 'FAIL: a valid update was refused';
end $$;

\echo 'a trip whose resource is now inactive follows its course while the pair does not change'
do $$
declare t uuid := pg_temp.trip(14); d uuid := pg_temp.driver(14); v uuid := pg_temp.vehicle(14);
begin
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  update vehicles set active = false where id = v;
  update trips set status = 'cancelado' where id = t;
  assert pg_temp.st(t) = 'cancelado', 'FAIL: the guard blocked a trip that kept its pair';
end $$;

\echo 'a trip enters assigned only with active resources, even when the pair was set before'
do $$
declare t uuid := pg_temp.trip(20); d uuid := pg_temp.driver(20); v uuid := pg_temp.vehicle(20);
begin
  update trips set driver_id = d, vehicle_id = v where id = t;
  update profiles set active = false where id = d;
  begin
    update trips set status = 'asignado' where id = t;
    raise exception 'FAIL: a trip entered assigned with an inactive driver';
  exception when others then
    assert sqlstate = 'LT703', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
  update profiles set active = true where id = d;
  update vehicles set active = false where id = v;
  begin
    update trips set status = 'asignado' where id = t;
    raise exception 'FAIL: a trip entered assigned with an inactive vehicle';
  exception when others then
    assert sqlstate = 'LT704', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
end $$;

\echo 'changing the driver or the vehicle of an assigned trip by hand needs active resources too'
do $$
declare
  t uuid := pg_temp.trip(24); d uuid := pg_temp.driver(24); v uuid := pg_temp.vehicle(24);
  off_driver uuid := pg_temp.driver(25, false); off_vehicle uuid := pg_temp.vehicle(25, false);
begin
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  begin
    update trips set driver_id = off_driver where id = t;
    raise exception 'FAIL: the driver of an assigned trip became inactive';
  exception when others then
    assert sqlstate = 'LT703', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
  begin
    update trips set vehicle_id = off_vehicle where id = t;
    raise exception 'FAIL: the vehicle of an assigned trip became inactive';
  exception when others then
    assert sqlstate = 'LT704', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
  assert (select driver_id = d and vehicle_id = v from trips where id = t), 'FAIL: a refused update changed the pair';
end $$;

\echo 'a trip is not created with an inactive resource'
do $$
declare off_driver uuid := pg_temp.driver(21, false); off_vehicle uuid := pg_temp.vehicle(21, false);
begin
  begin
    insert into trips (id, request_id, client_id, driver_id)
      values (pg_temp.uid('e', 21), '00000000-0000-0000-0000-0000000041b1', '00000000-0000-0000-0000-0000000041c1', off_driver);
    raise exception 'FAIL: a trip was created with an inactive driver';
  exception when others then
    assert sqlstate = 'LT703', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
  begin
    insert into trips (id, request_id, client_id, vehicle_id)
      values (pg_temp.uid('e', 22), '00000000-0000-0000-0000-0000000041b1', '00000000-0000-0000-0000-0000000041c1', off_vehicle);
    raise exception 'FAIL: a trip was created with an inactive vehicle';
  exception when others then
    assert sqlstate = 'LT704', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
end $$;

-- =====================================================================
-- Reassigning and retrying
-- =====================================================================
\echo 'an assigned trip can change its pair and keeps its status and history'
do $$
declare
  t uuid := pg_temp.trip(15); d uuid := pg_temp.driver(15); v uuid := pg_temp.vehicle(15);
  d2 uuid := pg_temp.driver(16); v2 uuid := pg_temp.vehicle(16);
begin
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  assert pg_temp.assign(pg_temp.ops(), t, d2, v2) = 'asignado', 'FAIL: not reassigned';
  assert (select driver_id = d2 and vehicle_id = v2 from trips where id = t), 'FAIL: the pair did not change';
  assert pg_temp.open_count(t) = 1 and pg_temp.total(t) = 2, 'FAIL: the first assignment is not closed and kept';
  assert (select count(*) from trip_events where trip_id = t and to_status = 'asignado') = 1,
    'FAIL: reassigning added an event of assignment';
  perform pg_temp.denied(pg_temp.ops(), t, pg_temp.driver(17, false), v2, 'LT703');
end $$;

\echo 'assigning the pair the trip already has changes nothing'
do $$
declare t uuid := pg_temp.trip(18); d uuid := pg_temp.driver(18); v uuid := pg_temp.vehicle(18); events int;
begin
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  events := pg_temp.ev(t);
  assert pg_temp.assign(pg_temp.ops(), t, d, v) = 'asignado', 'FAIL: the retry did not answer the status';
  assert pg_temp.ev(t) = events, 'FAIL: the retry left an event';
  assert pg_temp.open_count(t) = 1 and pg_temp.total(t) = 1, 'FAIL: the retry touched the assignments';
end $$;

\echo 'a retry of the pair the trip has is answered even if a resource was deactivated since'
do $$
declare t uuid := pg_temp.trip(23); d uuid := pg_temp.driver(23); v uuid := pg_temp.vehicle(23);
begin
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  update profiles set active = false where id = d;
  assert pg_temp.assign(pg_temp.ops(), t, d, v) = 'asignado', 'FAIL: the retry was refused after the deactivation';
end $$;

\echo 'a retry shows nothing to someone who is not operations'
do $$
declare t uuid := pg_temp.trip(19); d uuid := pg_temp.driver(19); v uuid := pg_temp.vehicle(19);
begin
  perform pg_temp.assign(pg_temp.ops(), t, d, v);
  perform pg_temp.denied(pg_temp.client(), t, d, v, '42501');
end $$;

-- =====================================================================
-- The function
-- =====================================================================
\echo 'the function is for signed-in people only and cannot be tricked by a search path'
do $$
begin
  assert has_function_privilege('authenticated', 'assign_trip(uuid, uuid, uuid)', 'execute'),
    'FAIL: signed-in people cannot call it';
  assert not has_function_privilege('anon', 'assign_trip(uuid, uuid, uuid)', 'execute'),
    'FAIL: anonymous people can call it';
  assert (select prosecdef from pg_proc where proname = 'assign_trip'), 'FAIL: it is not security definer';
  assert (select proconfig::text from pg_proc where proname = 'assign_trip') like '%search_path%',
    'FAIL: it has no fixed search path';
  assert not has_function_privilege('anon', 'guard_trip_resources()', 'execute'),
    'FAIL: anonymous people can call the guard';
  assert not has_function_privilege('authenticated', 'guard_trip_resources()', 'execute'),
    'FAIL: signed-in people can call the guard';
end $$;

\echo 'ALL ASSIGN TRIP CHECKS PASSED'
rollback;
