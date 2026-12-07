-- Who reads the events, the evidence rows and the evidence files of a trip (MVP-40). The detail page of
-- operations relies on these policies, so each role is asked what it sees. Every check raises on failure
-- and the whole script runs in a transaction that is rolled back, so it leaves no data. Local database only.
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

-- What a person sees of one trip: the events, the evidence rows and the files of the bucket.
create function pg_temp.seen(who text, sub text, trip uuid) returns text language plpgsql as $$
begin
  return pg_temp.call_as(who, sub, format(
    $q$select (select count(*) from trip_events where trip_id = %1$L)
         || '/' || (select count(*) from evidence where trip_id = %1$L)
         || '/' || (select count(*) from storage.objects
                    where bucket_id = 'evidence' and name like %1$L || '/%%')$q$, trip));
end $$;

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000' || lpad(n::text, 4, '0'))::uuid
$$;

-- People: 4401 operations; 4402 client of org A; 4403 client of org B; 4411 driver of trip A; 4412 driver of trip B.
insert into auth.users (id) select pg_temp.id(n) from unnest(array[4401, 4402, 4403, 4411, 4412]) as n;
insert into clients (id, name, rut) values
  (pg_temp.id(4491), 'Detail Org A', '70000031-1'),
  (pg_temp.id(4492), 'Detail Org B', '70000032-K');
insert into profiles (id, full_name, phone, role, client_id) values
  (pg_temp.id(4401), 'Ops Person', null, 'operaciones', null),
  (pg_temp.id(4402), 'Client A', null, 'cliente', pg_temp.id(4491)),
  (pg_temp.id(4403), 'Client B', null, 'cliente', pg_temp.id(4492)),
  (pg_temp.id(4411), 'Driver A', '+56944000011', 'conductor', null),
  (pg_temp.id(4412), 'Driver B', '+56944000012', 'conductor', null);
insert into drivers (id) values (pg_temp.id(4411)), (pg_temp.id(4412));
insert into vehicles (id, plate) values (pg_temp.id(4481), 'T44001'), (pg_temp.id(4482), 'T44002');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  (pg_temp.id(4471), pg_temp.id(4491), pg_temp.id(4401), now(), 'Carga A'),
  (pg_temp.id(4472), pg_temp.id(4492), pg_temp.id(4401), now(), 'Carga B');
-- Trip A (org A, driver A) with three events (one is the birth of the trip), two evidence rows and two files; trip B (org B, driver B) with two events and one row and file.
insert into trips (id, request_id, client_id) values
  (pg_temp.id(4461), pg_temp.id(4471), pg_temp.id(4491)),
  (pg_temp.id(4462), pg_temp.id(4472), pg_temp.id(4492));
-- The events come from the real flow: operations assigns, the driver of trip A accepts.
do $$
begin
  perform pg_temp.call_as('authenticated', pg_temp.id(4401)::text,
    format('select assign_trip(%L, %L, %L)::text', pg_temp.id(4461), pg_temp.id(4411), pg_temp.id(4481)));
  perform pg_temp.call_as('authenticated', pg_temp.id(4401)::text,
    format('select assign_trip(%L, %L, %L)::text', pg_temp.id(4462), pg_temp.id(4412), pg_temp.id(4482)));
  perform pg_temp.call_as('authenticated', pg_temp.id(4411)::text,
    format('select transition_trip(%L, ''aceptado'', null)::text', pg_temp.id(4461)));
end $$;
insert into evidence (trip_id, stage, kind, storage_path, created_by) values
  (pg_temp.id(4461), 'salida', 'foto', pg_temp.id(4461) || '/salida/a.jpg', pg_temp.id(4411)),
  (pg_temp.id(4461), 'salida', 'documento', pg_temp.id(4461) || '/salida/b.pdf', pg_temp.id(4411)),
  (pg_temp.id(4462), 'salida', 'foto', pg_temp.id(4462) || '/salida/c.jpg', pg_temp.id(4412));
insert into storage.objects (bucket_id, name) values
  ('evidence', pg_temp.id(4461) || '/salida/a.jpg'),
  ('evidence', pg_temp.id(4461) || '/salida/b.pdf'),
  ('evidence', pg_temp.id(4462) || '/salida/c.jpg');

\echo 'operations reads the events, the rows and the files of any trip'
do $$
begin
  assert pg_temp.seen('authenticated', pg_temp.id(4401)::text, pg_temp.id(4461)) = '3/2/2', 'FAIL: operations does not see trip A';
  assert pg_temp.seen('authenticated', pg_temp.id(4401)::text, pg_temp.id(4462)) = '2/1/1', 'FAIL: operations does not see trip B';
end $$;

\echo 'the client and the driver of a trip read its own'
do $$
begin
  assert pg_temp.seen('authenticated', pg_temp.id(4402)::text, pg_temp.id(4461)) = '3/2/2', 'FAIL: the client of trip A does not see it';
  assert pg_temp.seen('authenticated', pg_temp.id(4411)::text, pg_temp.id(4461)) = '3/2/2', 'FAIL: the driver of trip A does not see it';
  assert pg_temp.seen('authenticated', pg_temp.id(4403)::text, pg_temp.id(4462)) = '2/1/1', 'FAIL: the client of trip B does not see it';
  assert pg_temp.seen('authenticated', pg_temp.id(4412)::text, pg_temp.id(4462)) = '2/1/1', 'FAIL: the driver of trip B does not see it';
end $$;

\echo 'a client or a driver of another trip sees no event, row or file'
do $$
begin
  assert pg_temp.seen('authenticated', pg_temp.id(4403)::text, pg_temp.id(4461)) = '0/0/0', 'FAIL: a client of another organization sees trip A';
  assert pg_temp.seen('authenticated', pg_temp.id(4412)::text, pg_temp.id(4461)) = '0/0/0', 'FAIL: a driver of another trip sees trip A';
  assert pg_temp.seen('authenticated', pg_temp.id(4402)::text, pg_temp.id(4462)) = '0/0/0', 'FAIL: a client of another organization sees trip B';
  assert pg_temp.seen('authenticated', pg_temp.id(4411)::text, pg_temp.id(4462)) = '0/0/0', 'FAIL: a driver of another trip sees trip B';
end $$;

\echo 'a request without a session sees nothing'
do $$
begin
  begin
    assert pg_temp.seen('anon', null, pg_temp.id(4461)) = '0/0/0', 'FAIL: anonymous sees trip A';
  exception when insufficient_privilege then
    null; -- refused outright is also nothing to read
  end;
end $$;

\echo 'operations reads the name of the author of an event and of the driver of a trip'
do $$
begin
  assert pg_temp.call_as('authenticated', pg_temp.id(4401)::text, format(
    $q$select string_agg(p.full_name, ',' order by e.created_at) from trip_events e
         join profiles p on p.id = e.actor_id where e.trip_id = %L$q$, pg_temp.id(4461))) = 'Ops Person,Driver A',
    'FAIL: operations does not read the authors of the events';
  assert pg_temp.call_as('authenticated', pg_temp.id(4401)::text, format(
    $q$select p.full_name from trips t join drivers d on d.id = t.driver_id
         join profiles p on p.id = d.id where t.id = %L$q$, pg_temp.id(4461))) = 'Driver A',
    'FAIL: operations does not read the name of the driver';
end $$;

\echo 'nobody deletes the events or the evidence of a trip from the API'
do $$
declare who text;
begin
  foreach who in array array[pg_temp.id(4401)::text, pg_temp.id(4411)::text, pg_temp.id(4402)::text] loop
    begin
      perform pg_temp.call_as('authenticated', who, format('with d as (delete from evidence where trip_id = %L returning 1) select count(*)::text from d', pg_temp.id(4461)));
    exception when others then
      null; -- refused is as good as nothing deleted
    end;
    begin
      perform pg_temp.call_as('authenticated', who, format('with d as (delete from trip_events where trip_id = %L returning 1) select count(*)::text from d', pg_temp.id(4461)));
    exception when others then
      null;
    end;
  end loop;
  assert (select count(*) from evidence where trip_id = pg_temp.id(4461)) = 2, 'FAIL: evidence was deleted from the API';
  assert (select count(*) from trip_events where trip_id = pg_temp.id(4461)) = 3, 'FAIL: events were deleted from the API';
end $$;

\echo 'ALL TRIP DETAIL ACCESS CHECKS PASSED'
rollback;
