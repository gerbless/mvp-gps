-- Approving a request creates its trip (MVP-37). Every check raises on failure and the whole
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
    raise;
  end;
  execute 'reset role';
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

create function pg_temp.decide(req uuid, decision text, reason text default null,
  sub text default '00000000-0000-0000-0000-000000003701') returns text language sql as $$
  select pg_temp.call_as('authenticated', sub,
    format('select decide_transport_request(%L, %L, %L)', req, decision, reason))
$$;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000003701'),  -- operations
  ('00000000-0000-0000-0000-000000003702'),  -- client A
  ('00000000-0000-0000-0000-000000003703');  -- client B
insert into clients (id, name, rut) values
  ('00000000-0000-0000-0000-0000000037c1', 'Trip A', '70000015-k'),
  ('00000000-0000-0000-0000-0000000037c2', 'Trip B', '70000016-8');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000003701', 'Ops', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000003702', 'Client A', null, 'cliente', '00000000-0000-0000-0000-0000000037c1'),
  ('00000000-0000-0000-0000-000000003703', 'Client B', null, 'cliente', '00000000-0000-0000-0000-0000000037c2');

-- One request per case, so a check never depends on another. `owner` is the client it belongs to.
create function pg_temp.request(n int, st request_status default 'enviada',
  owner uuid default '00000000-0000-0000-0000-0000000037c1', reason text default null) returns uuid language plpgsql as $$
declare new_id uuid := ('00000000-0000-0000-0000-00000037e' || lpad(n::text, 3, '0'))::uuid;
begin
  insert into transport_requests (id, client_id, created_by, origin_address, destination_address,
    pickup_at, cargo_description, status, reject_reason)
  values (new_id, owner,
    case when owner = '00000000-0000-0000-0000-0000000037c1'
         then '00000000-0000-0000-0000-000000003702'::uuid
         else '00000000-0000-0000-0000-000000003703'::uuid end,
    'Origin', 'Destination', now() + interval '1 day', 'Cargo ' || n, st, reason);
  return new_id;
end $$;

create function pg_temp.trips_of(req uuid) returns int language sql as $$
  select count(*)::int from trips where request_id = req
$$;

\echo 'approving a sent request creates one pending trip tied to it'
do $$
declare
  req uuid := pg_temp.request(1);
  t trips;
begin
  assert pg_temp.trips_of(req) = 0, 'FAIL: a request starts without trips';
  assert pg_temp.decide(req, 'aprobada') = 'aprobada', 'FAIL: the request is not approved';
  assert pg_temp.trips_of(req) = 1, 'FAIL: approving does not create exactly one trip';

  select * into t from trips where request_id = req;
  assert t.status = 'pendiente', format('FAIL: the trip is %s, not pendiente', t.status);
  assert t.client_id = '00000000-0000-0000-0000-0000000037c1', 'FAIL: the trip is not for the client of the request';
  assert t.code ~ '^V-[0-9]{4,}$', format('FAIL: the trip code is %s', t.code);
  assert t.driver_id is null and t.vehicle_id is null, 'FAIL: a new trip has no driver or vehicle';
  assert t.creation_key = req::text, 'FAIL: the creation key of the trip is not the request';
end $$;

\echo 'each approval makes its own trip with its own code'
do $$
declare
  a uuid := pg_temp.request(2);
  b uuid := pg_temp.request(3);
begin
  perform pg_temp.decide(a, 'aprobada');
  perform pg_temp.decide(b, 'aprobada');
  assert (select count(distinct code) from trips where request_id in (a, b)) = 2,
    'FAIL: two trips share a code';
end $$;

\echo 'rejecting a request creates no trip'
do $$
declare req uuid := pg_temp.request(4);
begin
  perform pg_temp.decide(req, 'rechazada', 'No trucks that week');
  assert pg_temp.trips_of(req) = 0, 'FAIL: a rejected request has a trip';
end $$;

\echo 'approving again does not create another trip'
do $$
declare req uuid := pg_temp.request(5);
begin
  perform pg_temp.decide(req, 'aprobada');
  assert pg_temp.decide(req, 'aprobada') = 'aprobada', 'FAIL: the repeat is not answered';
  assert pg_temp.trips_of(req) = 1, 'FAIL: repeating the approval created a second trip';
end $$;

\echo 'the opposite decision of an approved request changes nothing and keeps its trip'
do $$
declare req uuid := pg_temp.request(6);
begin
  perform pg_temp.decide(req, 'aprobada');
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003701',
    format('select decide_transport_request(%L, %L, %L)', req, 'rechazada', 'Changed my mind'), 'LT504');
  assert (select status from transport_requests where id = req) = 'aprobada', 'FAIL: the request changed';
  assert pg_temp.trips_of(req) = 1, 'FAIL: the trip is gone or doubled';
end $$;

\echo 'approving an already approved request does not make a trip (the migration fills those in)'
do $$
declare req uuid := pg_temp.request(7, 'aprobada');
begin
  assert pg_temp.decide(req, 'aprobada') = 'aprobada', 'FAIL: the repeat is not answered';
  assert pg_temp.trips_of(req) = 0, 'FAIL: a repeated approval made a trip';
end $$;

\echo 'a trip that already carries the key of the request is not made twice'
do $$
declare req uuid := pg_temp.request(12);
begin
  insert into trips (request_id, client_id, creation_key)
  values (req, '00000000-0000-0000-0000-0000000037c1', req::text);
  assert pg_temp.decide(req, 'aprobada') = 'aprobada', 'FAIL: the approval failed over an existing trip';
  assert pg_temp.trips_of(req) = 1, 'FAIL: the approval made a second trip with the same key';
end $$;

\echo 'who is refused creates no trip'
do $$
declare req uuid := pg_temp.request(8);
begin
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003702',
    format('select decide_transport_request(%L, %L, null)', req, 'aprobada'), '42501');
  assert pg_temp.trips_of(req) = 0, 'FAIL: a refused approval left a trip';
  assert (select status from transport_requests where id = req) = 'enviada', 'FAIL: a refused approval changed the request';
end $$;

\echo 'all or nothing: if the trip cannot be made the request is not approved'
create function pg_temp.fail_trip() returns trigger language plpgsql as $$
begin
  raise exception 'no trips today' using errcode = 'LT316';
end $$;
create trigger fail_trip before insert on trips for each row execute function pg_temp.fail_trip();
do $$
declare req uuid := pg_temp.request(9);
begin
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003701',
    format('select decide_transport_request(%L, %L, null)', req, 'aprobada'), 'LT316');
  assert (select status from transport_requests where id = req) = 'enviada', 'FAIL: approved without its trip';
  assert (select decided_at is null and decided_by is null from transport_requests where id = req),
    'FAIL: a decision was recorded without its trip';
end $$;
drop trigger fail_trip on trips;

\echo 'a client sees the trip of its request and nobody else does'
do $$
declare
  mine uuid := pg_temp.request(10);
  theirs uuid := pg_temp.request(11, 'enviada', '00000000-0000-0000-0000-0000000037c2');
begin
  perform pg_temp.decide(mine, 'aprobada');
  perform pg_temp.decide(theirs, 'aprobada');
  assert pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003702',
    format('select count(*) from trips where request_id = %L', mine)) = '1',
    'FAIL: a client does not see its own trip';
  assert pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003702',
    format('select count(*) from trips where request_id = %L', theirs)) = '0',
    'FAIL: a client sees the trip of another client';
  assert pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003701',
    format('select count(*) from trips where request_id in (%L, %L)', mine, theirs)) = '2',
    'FAIL: operations does not see both trips';
end $$;

\echo 'ALL CREATE TRIP CHECKS PASSED'
rollback;
