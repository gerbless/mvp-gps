-- Permissions of the API roles and security definer functions (MVP-19).
-- Every check raises on failure and the whole script is rolled back.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),  -- active operations
  ('00000000-0000-0000-0000-00000000000b'),  -- active client
  ('00000000-0000-0000-0000-00000000000e'),  -- account without profile
  ('00000000-0000-0000-0000-0000000000a1'),  -- active driver
  ('00000000-0000-0000-0000-0000000000a2');  -- inactive driver

insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000000c1', 'Test client', '70000001-K');
insert into profiles (id, full_name, role, client_id, active) values
  ('00000000-0000-0000-0000-00000000000a', 'Ops', 'operaciones', null, true),
  ('00000000-0000-0000-0000-00000000000b', 'Client', 'cliente', '00000000-0000-0000-0000-0000000000c1', true),
  ('00000000-0000-0000-0000-0000000000a1', 'Driver', 'conductor', null, true),
  ('00000000-0000-0000-0000-0000000000a2', 'Former driver', 'conductor', null, true);
insert into drivers (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2');
insert into vehicles (id, plate) values
  ('00000000-0000-0000-0000-0000000000f1', 'PERM01'),
  ('00000000-0000-0000-0000-0000000000f2', 'PERM02');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1',
        '00000000-0000-0000-0000-00000000000b', now(), 'Cargo');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000f1', 'en_origen'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000f2', 'en_origen');
-- The driver is deactivated after the trip was assigned: assigning an inactive one is refused.
update profiles set active = false where id = '00000000-0000-0000-0000-0000000000a2';
insert into trip_exceptions (trip_id, reason, authorized_by, rule)
values ('00000000-0000-0000-0000-0000000000d1', 'Test', '00000000-0000-0000-0000-00000000000a', 'salida');

\echo 'security definer functions keep pg_temp last'
do $$
declare
  unsafe text;
begin
  select string_agg(p.proname, ', ') into unsafe
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not coalesce(p.proconfig::text, '') like '%search_path=public, pg_temp%';
  assert unsafe is null, 'FAIL: unsafe search_path in ' || unsafe;
end $$;

\echo 'API roles cannot truncate'
create table later_table (id int);
do $$
declare
  open_tables text;
begin
  select string_agg(r.role || ':' || t.tablename, ', ') into open_tables
  from pg_tables t
  cross join (values ('anon'), ('authenticated')) as r (role)
  where t.schemaname = 'public'
    and has_table_privilege(r.role, format('public.%I', t.tablename), 'TRUNCATE');
  assert open_tables is null, 'FAIL: truncate allowed on ' || open_tables;
end $$;

-- The default privileges revoke only reaches tables created by postgres, and postgres
-- cannot change the platform owner's defaults, so no other role may own a public table.
\echo 'every public table belongs to postgres'
do $$
declare
  foreign_tables text;
begin
  select string_agg(tablename || ' (' || tableowner || ')', ', ') into foreign_tables
  from pg_tables where schemaname = 'public' and tableowner <> 'postgres';
  assert foreign_tables is null, 'FAIL: tables outside the default privileges: ' || foreign_tables;
end $$;

\echo 'anonymous callers cannot ask about exceptions'
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  perform trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida');
  raise exception 'FAIL: anonymous caller ran trip_has_exception';
exception
  when insufficient_privilege then null;
end $$;

set local role authenticated;

\echo 'only operations learns about exceptions'
do $$
declare
  person text;
begin
  foreach person in array array['0b', '0e', 'a1', 'a2'] loop
    perform set_config('request.jwt.claims',
      format('{"sub":"00000000-0000-0000-0000-0000000000%s","role":"authenticated"}', person), true);
    assert not trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida'),
      'FAIL: ' || person || ' learned about an exception';
  end loop;
end $$;

\echo 'a signed-in token without a person is not the server'
set local request.jwt.claims = '{"role":"authenticated"}';
do $$
begin
  assert not trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida'),
    'FAIL: a token without a person learned about an exception';
end $$;

\echo 'an API role without any claims is not the server'
set local request.jwt.claims = '';
do $$
begin
  assert not trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida'),
    'FAIL: a request without claims learned about an exception';
end $$;

\echo 'a disabled driver drives no trip'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
do $$
begin
  assert not app_is_trip_driver('00000000-0000-0000-0000-0000000000d2'),
    'FAIL: disabled driver is still the driver';
end $$;

\echo 'an active driver drives its trip'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
do $$
begin
  assert app_is_trip_driver('00000000-0000-0000-0000-0000000000d1'), 'FAIL: driver lost its trip';
  assert not app_is_trip_driver('00000000-0000-0000-0000-0000000000d2'), 'FAIL: driver owns another trip';
end $$;

\echo 'operations still uses an authorized exception'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
do $$
begin
  assert trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida'), 'FAIL: operations cannot see it';
  -- The departure is the driver's; operations only authorized the exception that frees it.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  perform transition_trip('00000000-0000-0000-0000-0000000000d1', 'en_transito');
  assert (select status from trips where id = '00000000-0000-0000-0000-0000000000d1') = 'en_transito',
    'FAIL: the exception no longer allows the transition';
end $$;

\echo 'the server role still sees exceptions'
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
do $$
begin
  assert trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida'), 'FAIL: service role cannot see it';
end $$;

\echo 'direct SQL without an API role is the server'
reset role;
set local request.jwt.claims = '';
do $$
begin
  assert trip_has_exception('00000000-0000-0000-0000-0000000000d1', 'salida'), 'FAIL: direct SQL cannot see it';
end $$;

rollback;
\echo 'ALL PERMISSION CHECKS PASSED'
