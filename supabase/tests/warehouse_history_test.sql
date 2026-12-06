-- Warehouse history (MVP-27). Every check raises on failure and the whole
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

create function pg_temp.chain(entry text) returns text language sql as $$
  select coalesce(string_agg(type, ' ' order by created_at, id), '')
  from warehouse_entry_events where entry_id = ('00000000-0000-0000-0000-0000000035' || entry)::uuid
$$;

insert into auth.users (id) values ('00000000-0000-0000-0000-000000003501');
insert into profiles (id, full_name, phone, role)
  values ('00000000-0000-0000-0000-000000003501', 'Ops', null, 'operaciones');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000035c1', 'History Org', '70000022-2');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('00000000-0000-0000-0000-0000000035b1', '00000000-0000-0000-0000-0000000035c1',
          '00000000-0000-0000-0000-000000003501', now(), 'Carga');
insert into trips (id, request_id, client_id) values
  ('00000000-0000-0000-0000-0000000035d1', '00000000-0000-0000-0000-0000000035b1',
   '00000000-0000-0000-0000-0000000035c1');

\echo 'the database records the events of an entry'
insert into warehouse_entries (id, source, owner_name) values
  ('00000000-0000-0000-0000-0000000035e1', 'tercero', 'Acme'),
  ('00000000-0000-0000-0000-0000000035e2', 'tercero', 'Acme'),
  ('00000000-0000-0000-0000-0000000035e3', 'tercero', 'Acme');
do $$ begin assert pg_temp.chain('e1') = 'ingreso', 'FAIL: entry event: ' || pg_temp.chain('e1'); end $$;
insert into warehouse_dispatches (entry_id, dispatch_trip_id)
  values ('00000000-0000-0000-0000-0000000035e1', '00000000-0000-0000-0000-0000000035d1');
do $$ begin assert pg_temp.chain('e1') = 'ingreso despachado', 'FAIL: dispatch event: ' || pg_temp.chain('e1'); end $$;
update warehouse_entries set status = 'resuelto' where id = '00000000-0000-0000-0000-0000000035e2';
do $$ begin assert pg_temp.chain('e2') = 'ingreso resuelto', 'FAIL: resolve event: ' || pg_temp.chain('e2'); end $$;
update warehouse_entries set owner_name = 'Acme Ltda' where id = '00000000-0000-0000-0000-0000000035e3';
do $$ begin assert pg_temp.chain('e3') = 'ingreso', 'FAIL: a correction recorded an event: ' || pg_temp.chain('e3'); end $$;

\echo 'status events are not written by hand'
select pg_temp.refused($$insert into warehouse_entry_events (entry_id, type)
  values ('00000000-0000-0000-0000-0000000035e3', 'despachado')$$, 'LT315');
select pg_temp.refused($$insert into warehouse_entry_events (entry_id, type)
  values ('00000000-0000-0000-0000-0000000035e3', 'resuelto')$$, 'LT315');
select pg_temp.refused($$insert into warehouse_entry_events (entry_id, type)
  values ('00000000-0000-0000-0000-0000000035e3', 'ingreso')$$, 'LT315');

\echo 'the type is one of the allowed ones'
select pg_temp.refused($$insert into warehouse_entry_events (entry_id, type)
  values ('00000000-0000-0000-0000-0000000035e3', 'otro')$$, '23514');

\echo 'an alert is accepted only while the load is in stock'
insert into warehouse_entry_events (id, entry_id, type, created_at)
  values ('00000000-0000-0000-0000-0000000035f1', '00000000-0000-0000-0000-0000000035e3', 'alerta', '2000-01-01');
do $$
begin
  assert (select abs(extract(epoch from created_at - clock_timestamp())) < 60
    from warehouse_entry_events where id = '00000000-0000-0000-0000-0000000035f1'),
    'FAIL: event date comes from the client';
end $$;
select pg_temp.refused($$insert into warehouse_entry_events (entry_id, type)
  values ('00000000-0000-0000-0000-0000000035e1', 'alerta')$$, 'LT315');
select pg_temp.refused($$insert into warehouse_entry_events (entry_id, type)
  values ('00000000-0000-0000-0000-0000000035e2', 'alerta')$$, 'LT315');

\echo 'events cannot be changed or deleted'
select pg_temp.refused($$update warehouse_entry_events set type = 'alerta'
  where id = '00000000-0000-0000-0000-0000000035f1'$$, 'P0001');
select pg_temp.refused($$delete from warehouse_entry_events
  where id = '00000000-0000-0000-0000-0000000035f1'$$, 'P0001');

rollback;
\echo ALL WAREHOUSE HISTORY CHECKS PASSED
