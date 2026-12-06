-- Trip assignments and trip events (MVP-25). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back. Local database only.
\set ON_ERROR_STOP on
begin;

create function pg_temp.refused(statement text, expected text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    assert sqlstate = expected,
      format('FAIL: %s raised %s (%s), expected %s', statement, sqlstate, sqlerrm, expected);
    return;
  end;
  raise exception 'FAIL: accepted %', statement;
end $$;

-- Short ids: 1 ops, 2 and 3 drivers.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000002801'), ('00000000-0000-0000-0000-000000002802'),
  ('00000000-0000-0000-0000-000000002803');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000028c1', 'History Org', '70000013-3');
insert into profiles (id, full_name, phone, role) values
  ('00000000-0000-0000-0000-000000002801', 'Ops', null, 'operaciones'),
  ('00000000-0000-0000-0000-000000002802', 'Driver A', '+56911110021', 'conductor'),
  ('00000000-0000-0000-0000-000000002803', 'Driver B', '+56911110022', 'conductor');
insert into drivers (id) values
  ('00000000-0000-0000-0000-000000002802'), ('00000000-0000-0000-0000-000000002803');
insert into vehicles (id, plate) values
  ('00000000-0000-0000-0000-0000000028a1', 'HIS001'),
  ('00000000-0000-0000-0000-0000000028a2', 'HIS002');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028c1',
   '00000000-0000-0000-0000-000000002801', now(), 'Carga');

create function pg_temp.trip(suffix text, driver text default null, vehicle text default null,
                             state trip_status default 'pendiente')
returns void language sql as $$
  insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values (
    ('00000000-0000-0000-0000-0000000028' || suffix)::uuid,
    '00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028c1',
    case when driver is null then null else ('00000000-0000-0000-0000-00000000280' || driver)::uuid end,
    case when vehicle is null then null else ('00000000-0000-0000-0000-0000000028a' || vehicle)::uuid end,
    state)
$$;
create function pg_temp.move(suffix text, state trip_status)
returns void language sql as $$
  update trips set status = state where id = ('00000000-0000-0000-0000-0000000028' || suffix)::uuid
$$;
create function pg_temp.pair(suffix text, driver text, vehicle text)
returns void language sql as $$
  update trips set
    driver_id = ('00000000-0000-0000-0000-00000000280' || driver)::uuid,
    vehicle_id = ('00000000-0000-0000-0000-0000000028a' || vehicle)::uuid
  where id = ('00000000-0000-0000-0000-0000000028' || suffix)::uuid
$$;
create function pg_temp.open_count(suffix text)
returns bigint language sql as $$
  select count(*) from trip_assignments
  where trip_id = ('00000000-0000-0000-0000-0000000028' || suffix)::uuid and released_at is null
$$;
create function pg_temp.total(suffix text)
returns bigint language sql as $$
  select count(*) from trip_assignments
  where trip_id = ('00000000-0000-0000-0000-0000000028' || suffix)::uuid
$$;
create function pg_temp.chain(suffix text)
returns text language sql as $$
  select string_agg(coalesce(from_status::text, '-') || '>' || to_status::text, ' ' order by created_at, id)
  from trip_events where trip_id = ('00000000-0000-0000-0000-0000000028' || suffix)::uuid
$$;

\echo 'creating a trip records its first event'
select pg_temp.trip('d1');
do $$
begin
  assert pg_temp.chain('d1') = '->pendiente',
    'FAIL: first event of a new trip: ' || coalesce(pg_temp.chain('d1'), 'none');
  assert pg_temp.total('d1') = 0, 'FAIL: a pending trip has no assignment';
end $$;

\echo 'assigning a trip opens one assignment'
select pg_temp.pair('d1', '2', '1');
select pg_temp.move('d1', 'asignado');
do $$
begin
  assert pg_temp.open_count('d1') = 1, 'FAIL: one open assignment';
  assert exists (select 1 from trip_assignments
    where trip_id = '00000000-0000-0000-0000-0000000028d1'
      and driver_id = '00000000-0000-0000-0000-000000002802'
      and vehicle_id = '00000000-0000-0000-0000-0000000028a1'
      and released_at is null and assigned_at is not null), 'FAIL: assignment content';
end $$;

\echo 'changing the driver or the vehicle closes the assignment and opens another'
select pg_temp.pair('d1', '3', '1');
do $$
begin
  assert pg_temp.open_count('d1') = 1 and pg_temp.total('d1') = 2, 'FAIL: reassigned driver';
  assert (select driver_id from trip_assignments
    where trip_id = '00000000-0000-0000-0000-0000000028d1' and released_at is null)
    = '00000000-0000-0000-0000-000000002803', 'FAIL: the open one is the new driver';
end $$;
select pg_temp.pair('d1', '3', '2');
do $$
begin
  assert pg_temp.open_count('d1') = 1 and pg_temp.total('d1') = 3, 'FAIL: reassigned vehicle';
end $$;

\echo 'a trip that changes nothing about the pair keeps its assignment'
update trips set updated_at = now() where id = '00000000-0000-0000-0000-0000000028d1';
do $$
begin
  assert pg_temp.open_count('d1') = 1 and pg_temp.total('d1') = 3, 'FAIL: untouched pair';
end $$;

\echo 'going back to pending closes the assignment'
select pg_temp.move('d1', 'pendiente');
do $$
begin
  assert pg_temp.open_count('d1') = 0 and pg_temp.total('d1') = 3, 'FAIL: pending closes it';
end $$;
select pg_temp.move('d1', 'asignado');
do $$
begin
  assert pg_temp.open_count('d1') = 1 and pg_temp.total('d1') = 4, 'FAIL: assigned again';
end $$;

\echo 'accepting keeps the same assignment'
select pg_temp.move('d1', 'aceptado');
do $$
begin
  assert pg_temp.open_count('d1') = 1 and pg_temp.total('d1') = 4, 'FAIL: acceptance keeps it';
end $$;

\echo 'a finished trip has no open assignment'
select pg_temp.move('d1', 'en_origen');
insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/salida.jpg'),
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/salida2.jpg'),
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/salida3.jpg'),
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/salida4.jpg'),
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'documento', 'a/guia.pdf'),
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'video', 'a/360.mp4');
select pg_temp.move('d1', 'en_transito');
select pg_temp.move('d1', 'en_destino');
do $$
begin
  assert pg_temp.open_count('d1') = 1, 'FAIL: still open on the way';
end $$;
select pg_temp.move('d1', 'no_entregado');
do $$
begin
  assert pg_temp.open_count('d1') = 0, 'FAIL: not delivered closes it';
end $$;

select pg_temp.trip('d2', '2', '1', 'asignado');
select pg_temp.move('d2', 'cancelado');
do $$
begin
  assert pg_temp.open_count('d2') = 0 and pg_temp.total('d2') = 1, 'FAIL: cancelled closes it';
end $$;

select pg_temp.trip('d3', '2', '1', 'asignado');
select pg_temp.move('d3', 'aceptado');
select pg_temp.move('d3', 'en_origen');
insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000028d3', 'salida', 'foto', 'b/salida.jpg'),
  ('00000000-0000-0000-0000-0000000028d3', 'salida', 'foto', 'b/salida2.jpg'),
  ('00000000-0000-0000-0000-0000000028d3', 'salida', 'foto', 'b/salida3.jpg'),
  ('00000000-0000-0000-0000-0000000028d3', 'salida', 'foto', 'b/salida4.jpg'),
  ('00000000-0000-0000-0000-0000000028d3', 'salida', 'documento', 'b/guia.pdf'),
  ('00000000-0000-0000-0000-0000000028d3', 'salida', 'video', 'b/360.mp4');
select pg_temp.move('d3', 'en_transito');
select pg_temp.move('d3', 'en_destino');
insert into evidence (trip_id, stage, kind, storage_path, signer_name)
  values ('00000000-0000-0000-0000-0000000028d3', 'entrega', 'documento', 'b/entrega.jpg', 'Recibe');
select pg_temp.move('d3', 'entregado');
do $$
begin
  assert pg_temp.open_count('d3') = 0, 'FAIL: delivered closes it';
end $$;
select pg_temp.move('d3', 'cerrado');
do $$
begin
  assert pg_temp.open_count('d3') = 0 and pg_temp.total('d3') = 1, 'FAIL: closing a trip adds nothing';
end $$;

-- A rejected trip cannot be reached by an update, but it can be created that way.
select pg_temp.trip('d4', '3', '2', 'rechazado');
do $$
begin
  assert pg_temp.total('d4') = 0, 'FAIL: a rejected trip holds no assignment';
end $$;

\echo 'a trip created already assigned gets its assignment'
select pg_temp.trip('d5', '3', '2', 'asignado');
do $$
begin
  assert pg_temp.open_count('d5') = 1, 'FAIL: created assigned';
end $$;

\echo 'only the database writes assignments'
select pg_temp.refused($$insert into trip_assignments (trip_id, driver_id, vehicle_id)
  values ('00000000-0000-0000-0000-0000000028d1', '00000000-0000-0000-0000-000000002802',
          '00000000-0000-0000-0000-0000000028a1')$$, 'LT309');
select pg_temp.refused($$insert into trip_assignments (trip_id, driver_id, vehicle_id, assigned_by, assigned_at, released_at)
  values ('00000000-0000-0000-0000-0000000028d4', '00000000-0000-0000-0000-000000002803',
          '00000000-0000-0000-0000-0000000028a2', '00000000-0000-0000-0000-000000002801', now() - interval '1 year', now())$$, 'LT309');
select pg_temp.refused($$update trip_assignments set released_at = now() where released_at is null$$, 'LT309');
select pg_temp.refused($$update trip_assignments set driver_id = '00000000-0000-0000-0000-000000002802'$$, 'LT309');
select pg_temp.refused($$delete from trip_assignments$$, 'LT309');

\echo 'one open assignment per trip'
-- Even when the guard is out of the way, the table itself refuses a second open row.
alter table trip_assignments disable trigger trip_assignments_guard;
select pg_temp.refused($$insert into trip_assignments (trip_id, driver_id, vehicle_id)
  values ('00000000-0000-0000-0000-0000000028d5', '00000000-0000-0000-0000-000000002802',
          '00000000-0000-0000-0000-0000000028a1')$$, '23505');
alter table trip_assignments enable trigger trip_assignments_guard;

\echo 'the logged in user is the actor of events and assignments'
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000002801', true);
select pg_temp.trip('d6', '2', '2', 'asignado');
do $$
begin
  assert (select assigned_by from trip_assignments where trip_id = '00000000-0000-0000-0000-0000000028d6')
    = '00000000-0000-0000-0000-000000002801', 'FAIL: assignment author';
  assert (select actor_id from trip_events where trip_id = '00000000-0000-0000-0000-0000000028d6')
    = '00000000-0000-0000-0000-000000002801', 'FAIL: event actor';
end $$;

\echo 'the account of whoever assigned cannot be deleted'
select pg_temp.refused($$delete from auth.users where id = '00000000-0000-0000-0000-000000002801'$$, '23503');
select set_config('request.jwt.claim.sub', '', true);
-- Other references to the same account also refuse the delete, so the new one is checked on its own.
do $$
begin
  assert exists (select 1 from pg_constraint c
    where c.conrelid = 'trip_assignments'::regclass and c.contype = 'f'
      and c.confrelid = 'profiles'::regclass and c.confdeltype = 'a'),
    'FAIL: assigned_by must refuse deleting the account';
end $$;

\echo 'inside a trigger an assignment can only be closed, once'
create function pg_temp.probe()
returns trigger language plpgsql as $$
begin
  perform pg_temp.refused($q$update trip_assignments set released_at = now(), driver_id = '00000000-0000-0000-0000-000000002802'
    where trip_id = '00000000-0000-0000-0000-0000000028d5' and released_at is null$q$, 'LT309');
  perform pg_temp.refused($q$update trip_assignments set released_at = null
    where trip_id = '00000000-0000-0000-0000-0000000028d1' and released_at is not null$q$, 'LT309');
  perform pg_temp.refused($q$update trip_assignments set released_at = now()
    where trip_id = '00000000-0000-0000-0000-0000000028d1' and released_at is not null$q$, 'LT309');
  perform pg_temp.refused($q$insert into trip_assignments (trip_id, driver_id, vehicle_id, released_at)
    values ('00000000-0000-0000-0000-0000000028d5', '00000000-0000-0000-0000-000000002802',
            '00000000-0000-0000-0000-0000000028a1', now())$q$, 'LT309');
  perform pg_temp.refused($q$delete from trip_assignments$q$, 'LT309');
  return null;
end $$;
create trigger probe_trg after update on trips for each row execute function pg_temp.probe();
update trips set updated_at = now() where id = '00000000-0000-0000-0000-0000000028d4';
drop trigger probe_trg on trips;

\echo 'every status change leaves an event with its actor'
do $$
begin
  assert pg_temp.chain('d3') like '%asignado>aceptado aceptado>en_origen en_origen>en_transito en_transito>en_destino en_destino>entregado entregado>cerrado',
    'FAIL: chain of trip d3: ' || pg_temp.chain('d3');
  assert pg_temp.chain('d2') = '->asignado asignado>cancelado', 'FAIL: chain of trip d2: ' || pg_temp.chain('d2');
end $$;

\echo 'a rejected transition leaves no event'
select pg_temp.refused($$select pg_temp.move('d2', 'aceptado')$$, 'P0001');
do $$
begin
  assert pg_temp.chain('d2') = '->asignado asignado>cancelado', 'FAIL: rejected transition left an event';
end $$;

\echo 'an update that keeps the status records nothing'
update trips set updated_at = now() where id = '00000000-0000-0000-0000-0000000028d5';
do $$
begin
  assert pg_temp.chain('d5') = '->asignado', 'FAIL: unchanged status: ' || pg_temp.chain('d5');
end $$;

\echo 'events must describe a real transition'
select pg_temp.refused($$insert into trip_events (trip_id, from_status, to_status)
  values ('00000000-0000-0000-0000-0000000028d5', 'asignado', 'aceptado')$$, 'LT310');
select pg_temp.refused($$insert into trip_events (trip_id, from_status, to_status)
  values ('00000000-0000-0000-0000-0000000028d5', 'pendiente', 'asignado')$$, 'LT310');
select pg_temp.refused($$insert into trip_events (trip_id, from_status, to_status)
  values ('00000000-0000-0000-0000-0000000028d5', 'asignado', 'asignado')$$, 'LT310');
select pg_temp.refused($$insert into trip_events (trip_id, from_status, to_status)
  values ('00000000-0000-0000-0000-0000000028d5', null, 'asignado')$$, 'LT310');
do $$
begin
  assert pg_temp.chain('d5') = '->asignado', 'FAIL: forged events were stored';
end $$;

\echo 'events are written by the database and never edited'
select pg_temp.refused($$update trip_events set source = 'web'$$, 'P0001');
select pg_temp.refused($$delete from trip_events$$, 'P0001');
do $$
begin
  assert (select bool_and(source = 'system') from trip_events
    where trip_id = '00000000-0000-0000-0000-0000000028d3'), 'FAIL: source of automatic events';
  assert (select bool_and(created_at is not null) from trip_events), 'FAIL: event dates';
end $$;

\echo 'a coherent manual event is accepted and the server dates it'
alter table trips disable trigger trips_record_event;
update trips set status = 'cancelado' where id = '00000000-0000-0000-0000-0000000028d5';
insert into trip_events (trip_id, from_status, to_status, source, created_at)
  values ('00000000-0000-0000-0000-0000000028d5', 'asignado', 'cancelado', 'web', '2000-01-01');
alter table trips enable trigger trips_record_event;
do $$
begin
  assert (select created_at > now() - interval '1 minute' from trip_events
    where trip_id = '00000000-0000-0000-0000-0000000028d5' and to_status = 'cancelado'),
    'FAIL: the event keeps a forged date';
  assert pg_temp.chain('d5') = '->asignado asignado>cancelado', 'FAIL: manual event chain: ' || pg_temp.chain('d5');
end $$;

\echo 'ALL TRIP HISTORY CHECKS PASSED'
rollback;
