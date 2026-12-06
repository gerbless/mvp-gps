-- Row level security by role and by client (MVP-28). Every check raises on failure and the
-- whole script runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Rows the person sees (or, for a statement that returns them, changes); -1 when the database
-- denies the table to that role. Any other error is a failure.
create function pg_temp.rows_as(who text, sub text, q text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims',
    case when sub is null then json_build_object('role', who)::text
         else json_build_object('sub', sub, 'role', who)::text end, true);
  execute 'set local role ' || who;
  begin
    execute q into n;
  exception when insufficient_privilege then
    n := -1;
  end;
  execute 'reset role';
  return n;
end $$;

-- Fails unless the statement is refused (row level security or a missing permission).
create function pg_temp.refused_as(who text, sub text, stmt text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', sub, 'role', who)::text, true);
  execute 'set local role ' || who;
  begin
    execute stmt;
  exception when insufficient_privilege then
    execute 'reset role';
    return;
  end;
  execute 'reset role';
  raise exception 'FAIL: accepted as %: %', who, stmt;
end $$;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000002801'), ('00000000-0000-0000-0000-000000002802'),
  ('00000000-0000-0000-0000-000000002803'), ('00000000-0000-0000-0000-000000002804'),
  ('00000000-0000-0000-0000-000000002805'), ('00000000-0000-0000-0000-000000002806');
insert into clients (id, name, rut) values
  ('00000000-0000-0000-0000-0000000028c1', 'Org A', '70000026-5'), ('00000000-0000-0000-0000-0000000028c2', 'Org B', '70000027-3');
insert into profiles (id, full_name, phone, role, client_id, active) values
  ('00000000-0000-0000-0000-000000002801', 'Ops', null, 'operaciones', null, true),
  ('00000000-0000-0000-0000-000000002802', 'Client A', null, 'cliente', '00000000-0000-0000-0000-0000000028c1', true),
  ('00000000-0000-0000-0000-000000002803', 'Client B', null, 'cliente', '00000000-0000-0000-0000-0000000028c2', true),
  ('00000000-0000-0000-0000-000000002804', 'Driver A', '+56911110041', 'conductor', null, true),
  ('00000000-0000-0000-0000-000000002805', 'Driver B', '+56911110042', 'conductor', null, true),
  ('00000000-0000-0000-0000-000000002806', 'Former A', null, 'cliente', '00000000-0000-0000-0000-0000000028c1', false);
insert into sites (id, client_id, name) values
  ('00000000-0000-0000-0000-0000000028e1', '00000000-0000-0000-0000-0000000028c1', 'Site A'),
  ('00000000-0000-0000-0000-0000000028e2', '00000000-0000-0000-0000-0000000028c2', 'Site B');
insert into drivers (id) values
  ('00000000-0000-0000-0000-000000002804'), ('00000000-0000-0000-0000-000000002805');
insert into vehicles (id, plate) values
  ('00000000-0000-0000-0000-0000000028a1', 'RLS001'), ('00000000-0000-0000-0000-0000000028a2', 'RLS002');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'A'),
  ('00000000-0000-0000-0000-0000000028b2', '00000000-0000-0000-0000-0000000028c2', '00000000-0000-0000-0000-000000002803', now(), 'B');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-0000000028d1', '00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028c1',
   '00000000-0000-0000-0000-000000002804', '00000000-0000-0000-0000-0000000028a1', 'asignado'),
  ('00000000-0000-0000-0000-0000000028d2', '00000000-0000-0000-0000-0000000028b2', '00000000-0000-0000-0000-0000000028c2',
   '00000000-0000-0000-0000-000000002805', '00000000-0000-0000-0000-0000000028a2', 'asignado');
insert into evidence (trip_id, stage, kind, storage_path, created_by) values
  ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/1.jpg', '00000000-0000-0000-0000-000000002804'),
  ('00000000-0000-0000-0000-0000000028d2', 'salida', 'foto', 'b/1.jpg', '00000000-0000-0000-0000-000000002805');
insert into warehouse_entries (source, owner_name, owner_client_id) values
  ('tercero', 'Owner A', '00000000-0000-0000-0000-0000000028c1'),
  ('tercero', 'Owner B', '00000000-0000-0000-0000-0000000028c2');
insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000028d1', repeat('a', 64), now() + interval '1 day'),
  ('00000000-0000-0000-0000-0000000028d2', repeat('b', 64), now() + interval '1 day');

\echo 'every public table has row level security'
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity loop
    raise exception 'FAIL: % has no row level security', t;
  end loop;
end $$;

\echo 'the anonymous role holds no permission on any public table'
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') loop
    raise exception 'FAIL: anon holds a permission on %', t;
  end loop;
end $$;

\echo 'the server cannot truncate a business table but still writes to it'
do $$
declare t text; p text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and has_table_privilege('service_role', c.oid, 'TRUNCATE') loop
    raise exception 'FAIL: service_role can truncate %', t;
  end loop;
  foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
    assert has_table_privilege('service_role', 'public.trips', p), 'FAIL: service_role lost ' || p || ' on trips';
  end loop;
end $$;

\echo 'a table created later starts closed to anon and to truncate by the server'
create table public.rls_new_table (id uuid primary key default gen_random_uuid());
do $$
declare p text;
begin
  assert not has_table_privilege('anon', 'public.rls_new_table', 'SELECT, INSERT, UPDATE, DELETE'),
    'FAIL: anon can use a new table';
  assert not has_table_privilege('service_role', 'public.rls_new_table', 'TRUNCATE'),
    'FAIL: service_role can truncate a new table';
  foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
    assert has_table_privilege('service_role', 'public.rls_new_table', p), 'FAIL: service_role cannot ' || p || ' a new table';
  end loop;
end $$;
drop table public.rls_new_table;

\echo 'operations sees every client'
do $$
declare t text;
begin
  foreach t in array array['clients', 'transport_requests', 'trips', 'trip_events', 'evidence',
    'warehouse_entries', 'warehouse_entry_events', 'evidence_links'] loop
    assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002801', 'select count(*) from ' || t) >= 2,
      'FAIL: operations does not see both clients in ' || t;
  end loop;
end $$;

\echo 'a client sees only its own organization'
do $$
declare t text; who text;
begin
  foreach who in array array['00000000-0000-0000-0000-000000002802', '00000000-0000-0000-0000-000000002803'] loop
    foreach t in array array['clients', 'transport_requests', 'trips', 'trip_events', 'evidence', 'warehouse_entries'] loop
      assert pg_temp.rows_as('authenticated', who, 'select count(*) from ' || t) = 1,
        'FAIL: a client does not see exactly its own rows in ' || t;
    end loop;
    foreach t in array array['evidence_links', 'warehouse_entry_events', 'link_accesses', 'notifications',
      'trip_exceptions', 'trip_positions', 'vehicles', 'drivers'] loop
      assert pg_temp.rows_as('authenticated', who, 'select count(*) from ' || t) = 0,
        'FAIL: a client sees rows in ' || t;
    end loop;
  end loop;
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$select count(*) from trips where id = '00000000-0000-0000-0000-0000000028d2'$q$) = 0,
    'FAIL: client A reads the trip of client B by its identifier';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$select count(*) from transport_requests where id = '00000000-0000-0000-0000-0000000028b2'$q$) = 0,
    'FAIL: client A reads the request of client B by its identifier';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$select app_is_trip_client('00000000-0000-0000-0000-0000000028d2')::int$q$) = 0,
    'FAIL: client A is the client of the trip of client B';
end $$;

\echo 'a driver sees only its own trips'
do $$
declare t text;
begin
  foreach t in array array['trips', 'trip_events', 'evidence', 'vehicles', 'drivers'] loop
    assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804', 'select count(*) from ' || t) = 1,
      'FAIL: driver A does not see exactly its own rows in ' || t;
  end loop;
  foreach t in array array['clients', 'transport_requests', 'warehouse_entries', 'evidence_links', 'notifications'] loop
    assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804', 'select count(*) from ' || t) = 0,
      'FAIL: a driver sees rows in ' || t;
  end loop;
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804',
    $q$select count(*) from trips where id = '00000000-0000-0000-0000-0000000028d2'$q$) = 0,
    'FAIL: driver A reads the trip of driver B by its identifier';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804',
    $q$select count(*) from vehicles where id = '00000000-0000-0000-0000-0000000028a2'$q$) = 0,
    'FAIL: driver A reads the vehicle of driver B';
end $$;

\echo 'a disabled profile sees nothing'
do $$
declare t text;
begin
  foreach t in array array['clients', 'transport_requests', 'trips', 'evidence', 'warehouse_entries'] loop
    assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002806', 'select count(*) from ' || t) = 0,
      'FAIL: a disabled profile sees rows in ' || t;
  end loop;
end $$;

\echo 'someone not signed in is denied every business table'
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') loop
    assert pg_temp.rows_as('anon', null, 'select count(*) from ' || t) <= 0,
      'FAIL: an anonymous caller reads ' || t;
  end loop;
end $$;

\echo 'a client writes only for its own organization'
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into transport_requests (client_id, created_by, pickup_at, cargo_description)
    values ('00000000-0000-0000-0000-0000000028c2', '00000000-0000-0000-0000-000000002802', now(), 'x')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into transport_requests (client_id, created_by, pickup_at, cargo_description)
    values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002803', now(), 'x')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into request_contacts (request_id, role, name, phone)
    values ('00000000-0000-0000-0000-0000000028b2', 'aviso', 'x', '+5691111')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into evidence_links (trip_id, token_hash, expires_at)
    values ('00000000-0000-0000-0000-0000000028d1', repeat('c', 64), now() + interval '1 day')$$);

\echo 'a client can only use sites of its own organization'
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into transport_requests (client_id, created_by, pickup_at, cargo_description, origin_site_id)
    values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'x',
            '00000000-0000-0000-0000-0000000028e2')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into transport_requests (client_id, created_by, pickup_at, cargo_description, destination_site_id)
    values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'x',
            '00000000-0000-0000-0000-0000000028e2')$$);
do $$
begin
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$with r as (insert into transport_requests (client_id, created_by, pickup_at, cargo_description, origin_site_id, destination_site_id)
      values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'own sites',
              '00000000-0000-0000-0000-0000000028e1', '00000000-0000-0000-0000-0000000028e1') returning 1)
      select count(*) from r$q$) = 1,
    'FAIL: a client could not use its own sites';
end $$;

\echo 'a client cannot approve its own request'
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into transport_requests (client_id, created_by, pickup_at, cargo_description, status)
    values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'x', 'aprobada')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002802',
  $$insert into transport_requests (client_id, created_by, pickup_at, cargo_description, reject_reason)
    values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'x', 'because')$$);

\echo 'a client creates a normal request, and operations may create it in any state'
do $$
begin
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$with r as (insert into transport_requests (client_id, created_by, pickup_at, cargo_description)
      values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002802', now(), 'ok') returning status)
      select count(*) from r where status = 'enviada'$q$) = 1,
    'FAIL: a normal request was not accepted as enviada';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002801',
    $q$with r as (insert into transport_requests (client_id, created_by, pickup_at, cargo_description, status)
      values ('00000000-0000-0000-0000-0000000028c1', '00000000-0000-0000-0000-000000002801', now(), 'ops', 'aprobada') returning 1)
      select count(*) from r$q$) = 1,
    'FAIL: operations cannot create an approved request';
end $$;

\echo 'a client and a driver change nothing they should not'
do $$
begin
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$with r as (update trips set status = 'cancelado' where id = '00000000-0000-0000-0000-0000000028d1' returning 1) select count(*) from r$q$) = 0,
    'FAIL: a client updated a trip';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$with r as (update profiles set role = 'operaciones' where id = '00000000-0000-0000-0000-000000002802' returning 1) select count(*) from r$q$) = 0,
    'FAIL: a client changed its own role';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002802',
    $q$with r as (delete from transport_requests where id = '00000000-0000-0000-0000-0000000028b1' returning 1) select count(*) from r$q$) = 0,
    'FAIL: a client deleted a request';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804',
    $q$with r as (update trips set status = 'aceptado' where id = '00000000-0000-0000-0000-0000000028d1' returning 1) select count(*) from r$q$) = 0,
    'FAIL: a driver updated a trip';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804',
    $q$with r as (update evidence set storage_path = 'x' where trip_id = '00000000-0000-0000-0000-0000000028d1' returning 1) select count(*) from r$q$) = 0,
    'FAIL: a driver updated evidence';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002801',
    $q$with r as (update evidence set storage_path = 'x' returning 1) select count(*) from r$q$) = 0,
    'FAIL: operations updated evidence';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002801',
    $q$with r as (delete from evidence returning 1) select count(*) from r$q$) = 0,
    'FAIL: operations deleted evidence';
end $$;

\echo 'a driver writes evidence and incidents only for its own trips and in its own name'
do $$
begin
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804',
    $q$with r as (insert into evidence (trip_id, stage, kind, storage_path, created_by)
      values ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/2.jpg', '00000000-0000-0000-0000-000000002804') returning 1)
      select count(*) from r$q$) = 1,
    'FAIL: a driver could not add evidence to its trip';
  assert pg_temp.rows_as('authenticated', '00000000-0000-0000-0000-000000002804',
    $q$with r as (insert into incidents (trip_id, type, created_by)
      values ('00000000-0000-0000-0000-0000000028d1', 'x', '00000000-0000-0000-0000-000000002804') returning 1)
      select count(*) from r$q$) = 1,
    'FAIL: a driver could not report an incident on its trip';
end $$;
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002804',
  $$insert into evidence (trip_id, stage, kind, storage_path, created_by)
    values ('00000000-0000-0000-0000-0000000028d2', 'salida', 'foto', 'a/3.jpg', '00000000-0000-0000-0000-000000002804')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002804',
  $$insert into evidence (trip_id, stage, kind, storage_path, created_by)
    values ('00000000-0000-0000-0000-0000000028d1', 'salida', 'foto', 'a/4.jpg', '00000000-0000-0000-0000-000000002805')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002804',
  $$insert into incidents (trip_id, type, created_by)
    values ('00000000-0000-0000-0000-0000000028d2', 'x', '00000000-0000-0000-0000-000000002804')$$);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000002804',
  $$insert into incidents (trip_id, type, created_by)
    values ('00000000-0000-0000-0000-0000000028d1', 'x', '00000000-0000-0000-0000-000000002805')$$);

\echo 'ALL RLS ISOLATION CHECKS PASSED'
rollback;
