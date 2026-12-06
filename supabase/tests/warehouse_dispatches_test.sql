-- Warehouse dispatches (MVP-27). Every check raises on failure and the whole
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

create function pg_temp.status(entry text) returns warehouse_status language sql as $$
  select status from warehouse_entries where id = ('00000000-0000-0000-0000-0000000034' || entry)::uuid
$$;
create function pg_temp.dispatch(entry text, trip text) returns void language sql as $$
  insert into warehouse_dispatches (entry_id, dispatch_trip_id)
  values (('00000000-0000-0000-0000-0000000034' || entry)::uuid,
          ('00000000-0000-0000-0000-0000000034' || trip)::uuid)
$$;

-- Trips: d1 delivered (origin of a trip entry), d2 and d3 pending (exit trips).
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000003401'), ('00000000-0000-0000-0000-000000003402');
insert into profiles (id, full_name, phone, role) values
  ('00000000-0000-0000-0000-000000003401', 'Ops', null, 'operaciones'),
  ('00000000-0000-0000-0000-000000003402', 'Driver', '+56911110034', 'conductor');
insert into drivers (id) values ('00000000-0000-0000-0000-000000003402');
insert into vehicles (id, plate) values ('00000000-0000-0000-0000-0000000034a1', 'DIS001');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000034c1', 'Dispatch Org', '70000020-6');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('00000000-0000-0000-0000-0000000034b1', '00000000-0000-0000-0000-0000000034c1',
          '00000000-0000-0000-0000-000000003401', now(), 'Carga');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-0000000034d1', '00000000-0000-0000-0000-0000000034b1',
   '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-000000003402',
   '00000000-0000-0000-0000-0000000034a1', 'entregado'),
  ('00000000-0000-0000-0000-0000000034d2', '00000000-0000-0000-0000-0000000034b1',
   '00000000-0000-0000-0000-0000000034c1', null, null, 'pendiente'),
  ('00000000-0000-0000-0000-0000000034d3', '00000000-0000-0000-0000-0000000034b1',
   '00000000-0000-0000-0000-0000000034c1', null, null, 'pendiente');
insert into warehouse_entries (id, source, trip_id, owner_name) values
  ('00000000-0000-0000-0000-0000000034e1', 'viaje', '00000000-0000-0000-0000-0000000034d1', 'Acme'),
  ('00000000-0000-0000-0000-0000000034e2', 'tercero', null, 'Acme'),
  ('00000000-0000-0000-0000-0000000034e3', 'tercero', null, 'Acme'),
  ('00000000-0000-0000-0000-0000000034e4', 'tercero', null, 'Acme');

\echo 'a load in stock is dispatched to a new trip'
select pg_temp.dispatch('e2', 'd2');
do $$ begin assert pg_temp.status('e2') = 'despachado', 'FAIL: entry not dispatched'; end $$;

\echo 'a load is dispatched once'
select pg_temp.refused($$select pg_temp.dispatch('e2', 'd3')$$, 'LT315');
select pg_temp.refused($$insert into warehouse_dispatches (entry_id, dispatch_trip_id)
  select '00000000-0000-0000-0000-0000000034e3', t from (values
    ('00000000-0000-0000-0000-0000000034d2'::uuid), ('00000000-0000-0000-0000-0000000034d3'::uuid)) v(t)$$,
  '23505');
do $$
begin
  assert pg_temp.status('e3') = 'en_stock', 'FAIL: refused statement changed the entry';
  assert (select count(*) from warehouse_dispatches
    where entry_id = '00000000-0000-0000-0000-0000000034e3') = 0, 'FAIL: refused dispatches were kept';
end $$;

\echo 'a resolved load is not dispatched'
update warehouse_entries set status = 'resuelto' where id = '00000000-0000-0000-0000-0000000034e4';
select pg_temp.refused($$select pg_temp.dispatch('e4', 'd2')$$, 'LT315');

\echo 'the exit trip is not the origin trip'
select pg_temp.refused($$select pg_temp.dispatch('e1', 'd1')$$, 'LT315');
select pg_temp.dispatch('e1', 'd3');
do $$ begin assert pg_temp.status('e1') = 'despachado', 'FAIL: trip entry not dispatched'; end $$;

\echo 'the exit trip is still valid when the load is dispatched'
insert into trips (id, request_id, client_id, status) values
  ('00000000-0000-0000-0000-0000000034d4', '00000000-0000-0000-0000-0000000034b1',
   '00000000-0000-0000-0000-0000000034c1', 'cancelado'),
  ('00000000-0000-0000-0000-0000000034d5', '00000000-0000-0000-0000-0000000034b1',
   '00000000-0000-0000-0000-0000000034c1', 'rechazado'),
  ('00000000-0000-0000-0000-0000000034d6', '00000000-0000-0000-0000-0000000034b1',
   '00000000-0000-0000-0000-0000000034c1', 'pendiente');
insert into warehouse_entries (id, source, owner_name)
  values ('00000000-0000-0000-0000-0000000034e6', 'tercero', 'Acme');
select pg_temp.refused($$select pg_temp.dispatch('e6', 'd4')$$, 'LT315');
select pg_temp.refused($$select pg_temp.dispatch('e6', 'd5')$$, 'LT315');
do $$ begin assert pg_temp.status('e6') = 'en_stock', 'FAIL: refused dispatch changed the entry'; end $$;
select pg_temp.dispatch('e6', 'd6');
update trips set status = 'cancelado' where id = '00000000-0000-0000-0000-0000000034d6';
do $$
begin
  assert pg_temp.status('e6') = 'despachado', 'FAIL: cancelling the exit trip changed the entry';
  assert (select count(*) from warehouse_dispatches
    where entry_id = '00000000-0000-0000-0000-0000000034e6') = 1, 'FAIL: dispatch lost';
end $$;

\echo 'the server dates the dispatch'
insert into warehouse_entries (id, source, owner_name)
  values ('00000000-0000-0000-0000-0000000034e5', 'tercero', 'Acme');
insert into warehouse_dispatches (id, entry_id, dispatch_trip_id, created_at) values
  ('00000000-0000-0000-0000-0000000034f5', '00000000-0000-0000-0000-0000000034e5',
   '00000000-0000-0000-0000-0000000034d2', '2000-01-01');
do $$
begin
  assert (select abs(extract(epoch from created_at - clock_timestamp())) < 60
    from warehouse_dispatches where id = '00000000-0000-0000-0000-0000000034f5'),
    'FAIL: dispatch date comes from the client';
end $$;

\echo 'a dispatch cannot be changed or deleted'
select pg_temp.refused($$update warehouse_dispatches set dispatch_trip_id = '00000000-0000-0000-0000-0000000034d3'
  where id = '00000000-0000-0000-0000-0000000034f5'$$, 'P0001');
select pg_temp.refused($$delete from warehouse_dispatches
  where id = '00000000-0000-0000-0000-0000000034f5'$$, 'P0001');

rollback;
\echo ALL WAREHOUSE DISPATCH CHECKS PASSED
