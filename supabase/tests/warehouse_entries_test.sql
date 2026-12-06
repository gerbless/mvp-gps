-- Warehouse entries (MVP-27). Every check raises on failure and the whole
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

-- Trips: d1 pending, d2 delivered, d3 closed, d4 delivered.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000003301'), ('00000000-0000-0000-0000-000000003302');
insert into profiles (id, full_name, phone, role) values
  ('00000000-0000-0000-0000-000000003301', 'Ops', null, 'operaciones'),
  ('00000000-0000-0000-0000-000000003302', 'Driver', '+56911110033', 'conductor');
insert into drivers (id) values ('00000000-0000-0000-0000-000000003302');
insert into vehicles (id, plate) values ('00000000-0000-0000-0000-0000000033a1', 'WHE001');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000033c1', 'Warehouse Org', '70000021-4');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('00000000-0000-0000-0000-0000000033b1', '00000000-0000-0000-0000-0000000033c1',
          '00000000-0000-0000-0000-000000003301', now(), 'Carga');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-0000000033d1', '00000000-0000-0000-0000-0000000033b1',
   '00000000-0000-0000-0000-0000000033c1', null, null, 'pendiente'),
  ('00000000-0000-0000-0000-0000000033d2', '00000000-0000-0000-0000-0000000033b1',
   '00000000-0000-0000-0000-0000000033c1', '00000000-0000-0000-0000-000000003302',
   '00000000-0000-0000-0000-0000000033a1', 'entregado'),
  ('00000000-0000-0000-0000-0000000033d3', '00000000-0000-0000-0000-0000000033b1',
   '00000000-0000-0000-0000-0000000033c1', '00000000-0000-0000-0000-000000003302',
   '00000000-0000-0000-0000-0000000033a1', 'entregado'),
  ('00000000-0000-0000-0000-0000000033d4', '00000000-0000-0000-0000-0000000033b1',
   '00000000-0000-0000-0000-0000000033c1', '00000000-0000-0000-0000-000000003302',
   '00000000-0000-0000-0000-0000000033a1', 'entregado');
update trips set status = 'cerrado' where id = '00000000-0000-0000-0000-0000000033d3';

\echo 'a third party enters directly and stays in stock'
insert into warehouse_entries (id, source, owner_name, owner_rut, entered_at, created_at) values
  ('00000000-0000-0000-0000-0000000033e1', 'tercero', 'Acme', '11.111.111-1', '2000-01-01', '2000-01-01');
do $$
begin
  assert (select status = 'en_stock' from warehouse_entries
    where id = '00000000-0000-0000-0000-0000000033e1'), 'FAIL: not in stock';
  assert (select abs(extract(epoch from entered_at - clock_timestamp())) < 60
    and abs(extract(epoch from created_at - clock_timestamp())) < 60
    from warehouse_entries where id = '00000000-0000-0000-0000-0000000033e1'),
    'FAIL: dates come from the client';
end $$;

\echo 'the source matches the trip'
select pg_temp.refused($$insert into warehouse_entries (source, owner_name) values ('viaje', 'Acme')$$, '23514');
select pg_temp.refused($$insert into warehouse_entries (source, trip_id, owner_name) values
  ('tercero', '00000000-0000-0000-0000-0000000033d2', 'Acme')$$, '23514');

\echo 'a trip enters once, and only after it was delivered'
select pg_temp.refused($$insert into warehouse_entries (source, trip_id, owner_name) values
  ('viaje', '00000000-0000-0000-0000-0000000033d1', 'Acme')$$, 'LT315');
insert into warehouse_entries (id, source, trip_id, owner_name) values
  ('00000000-0000-0000-0000-0000000033e2', 'viaje', '00000000-0000-0000-0000-0000000033d2', 'Acme'),
  ('00000000-0000-0000-0000-0000000033e3', 'viaje', '00000000-0000-0000-0000-0000000033d3', 'Acme');
select pg_temp.refused($$insert into warehouse_entries (source, trip_id, owner_name) values
  ('viaje', '00000000-0000-0000-0000-0000000033d2', 'Other')$$, '23505');

\echo 'the owner, the RUT and the threshold are valid'
select pg_temp.refused($$insert into warehouse_entries (source, owner_name) values ('tercero', '')$$, '23514');
select pg_temp.refused($$insert into warehouse_entries (source, owner_name) values ('tercero', '   ')$$, '23514');
select pg_temp.refused($$insert into warehouse_entries (source, owner_name, owner_rut) values ('tercero', 'Acme', ' ')$$, '23514');
select pg_temp.refused($$insert into warehouse_entries (source, owner_name, threshold_days) values ('tercero', 'Acme', 0)$$, '23514');
select pg_temp.refused($$insert into warehouse_entries (source, owner_name, threshold_days) values ('tercero', 'Acme', -3)$$, '23514');

\echo 'an entry is born in stock'
select pg_temp.refused($$insert into warehouse_entries (source, owner_name, status) values ('tercero', 'Acme', 'despachado')$$, 'LT315');
select pg_temp.refused($$insert into warehouse_entries (source, owner_name, status) values ('tercero', 'Acme', 'resuelto')$$, 'LT315');

\echo 'stock is resolved by hand and never leaves a final state'
select pg_temp.refused($$update warehouse_entries set status = 'despachado'
  where id = '00000000-0000-0000-0000-0000000033e1'$$, 'LT315');
update warehouse_entries set status = 'resuelto' where id = '00000000-0000-0000-0000-0000000033e1';
do $$
begin
  assert (select status = 'resuelto' from warehouse_entries
    where id = '00000000-0000-0000-0000-0000000033e1'), 'FAIL: not resolved';
end $$;
select pg_temp.refused($$update warehouse_entries set status = 'en_stock'
  where id = '00000000-0000-0000-0000-0000000033e1'$$, 'LT315');
select pg_temp.refused($$update warehouse_entries set status = 'despachado'
  where id = '00000000-0000-0000-0000-0000000033e1'$$, 'LT315');

\echo 'the origin, the trip and the dates do not change'
select pg_temp.refused($$update warehouse_entries set source = 'tercero'
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');
select pg_temp.refused($$update warehouse_entries set trip_id = null
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');
select pg_temp.refused($$update warehouse_entries set trip_id = '00000000-0000-0000-0000-0000000033d4'
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');
select pg_temp.refused($$update warehouse_entries set entered_at = '2000-01-01'
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');
select pg_temp.refused($$update warehouse_entries set created_at = '2000-01-01'
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');
select pg_temp.refused($$update warehouse_entries set id = '00000000-0000-0000-0000-0000000033ee'
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');

\echo 'the data about the owner can be corrected'
update warehouse_entries set owner_name = 'Acme Ltda', owner_rut = '22.222.222-2', threshold_days = 10,
  description = 'Pallets' where id = '00000000-0000-0000-0000-0000000033e2';
do $$
begin
  assert (select owner_name = 'Acme Ltda' and threshold_days = 10 from warehouse_entries
    where id = '00000000-0000-0000-0000-0000000033e2'), 'FAIL: correction lost';
end $$;
select pg_temp.refused($$update warehouse_entries set owner_name = ''
  where id = '00000000-0000-0000-0000-0000000033e2'$$, '23514');

\echo 'an entry is never deleted'
select pg_temp.refused($$delete from warehouse_entries
  where id = '00000000-0000-0000-0000-0000000033e2'$$, 'LT315');

rollback;
\echo ALL WAREHOUSE ENTRY CHECKS PASSED
