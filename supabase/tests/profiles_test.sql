-- Profile and role rules (MVP-19). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back, so it leaves no data.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),  -- active operations
  ('00000000-0000-0000-0000-00000000000b'),  -- active client
  ('00000000-0000-0000-0000-00000000000c'),  -- inactive client
  ('00000000-0000-0000-0000-00000000000d'),  -- inactive operations
  ('00000000-0000-0000-0000-00000000000e'),  -- account without profile
  ('00000000-0000-0000-0000-00000000000f'),  -- used by rejected inserts
  ('00000000-0000-0000-0000-0000000000a1'),  -- active driver
  ('00000000-0000-0000-0000-0000000000a2');  -- inactive driver

insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000000c1', 'Test client', '70000010-9');

insert into profiles (id, full_name, role, client_id, active) values
  ('00000000-0000-0000-0000-00000000000a', 'Ops', 'operaciones', null, true),
  ('00000000-0000-0000-0000-00000000000b', 'Client', 'cliente', '00000000-0000-0000-0000-0000000000c1', true),
  ('00000000-0000-0000-0000-00000000000c', 'Former client', 'cliente', '00000000-0000-0000-0000-0000000000c1', false),
  ('00000000-0000-0000-0000-00000000000d', 'Former ops', 'operaciones', null, false),
  ('00000000-0000-0000-0000-0000000000a1', 'Driver', 'conductor', null, true),
  ('00000000-0000-0000-0000-0000000000a2', 'Former driver', 'conductor', null, true);

insert into drivers (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2');

insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1',
        '00000000-0000-0000-0000-00000000000b', now(), 'Cargo');

-- One trip per driver, each with a stored evidence object.
insert into trips (id, request_id, client_id, driver_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2');
-- The driver is deactivated after the trip was made: assigning an inactive one is refused.
update profiles set active = false where id = '00000000-0000-0000-0000-0000000000a2';
insert into storage.objects (bucket_id, name) values
  ('evidence', '00000000-0000-0000-0000-0000000000d1/salida/a.jpg'),
  ('evidence', '00000000-0000-0000-0000-0000000000d2/salida/b.jpg');

\echo 'organization rules'
do $$
declare
  bad record;
begin
  for bad in
    select * from (values
      ('cliente'::user_role, null::uuid),
      ('operaciones'::user_role, '00000000-0000-0000-0000-0000000000c1'::uuid),
      ('conductor'::user_role, '00000000-0000-0000-0000-0000000000c1'::uuid)
    ) as t (role, client_id)
  loop
    begin
      insert into profiles (id, full_name, role, client_id)
      values ('00000000-0000-0000-0000-00000000000f', 'Bad', bad.role, bad.client_id);
      raise exception 'FAIL: % with client % was accepted', bad.role, bad.client_id;
    exception
      when check_violation then null;
    end;
  end loop;
end $$;

-- Runs the following statements as a signed-in person, subject to RLS.
set local role authenticated;

\echo 'active client'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
do $$
begin
  assert app_role() = 'cliente', 'FAIL: active client has no role';
  assert (select count(*) from transport_requests) = 1, 'FAIL: active client cannot read its requests';
  assert (select count(*) from profiles) = 1, 'FAIL: client reads other profiles';
  update profiles set role = 'operaciones', client_id = null where id = auth.uid();
  assert (select role from profiles where id = auth.uid()) = 'cliente', 'FAIL: client changed its own role';
end $$;

\echo 'inactive client'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
do $$
begin
  assert app_role() is null, 'FAIL: inactive client keeps a role';
  assert app_client_id() is null, 'FAIL: inactive client keeps its organization';
  assert (select count(*) from clients) = 0, 'FAIL: inactive client reads clients';
  assert (select count(*) from transport_requests) = 0, 'FAIL: inactive client reads requests';
  assert (select count(*) from profiles where not active) = 1, 'FAIL: inactive client cannot read its own profile';
  assert (select count(*) from trips) = 0, 'FAIL: inactive client reads trips';
  begin
    insert into transport_requests (client_id, created_by, pickup_at, cargo_description)
    values ('00000000-0000-0000-0000-0000000000c1', auth.uid(), now(), 'Rejected');
    raise exception 'FAIL: inactive client created a request';
  exception
    when insufficient_privilege then null;
  end;
end $$;

\echo 'inactive operations'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}';
do $$
begin
  assert app_role() is null, 'FAIL: inactive operations keeps a role';
  assert (select count(*) from profiles) = 1, 'FAIL: inactive operations reads other profiles';
  update profiles set active = true where id = auth.uid();
  assert not (select active from profiles where id = auth.uid()), 'FAIL: inactive profile reactivated itself';
end $$;

\echo 'active driver'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
do $$
begin
  assert app_role() = 'conductor', 'FAIL: active driver has no role';
  assert (select count(*) from trips) = 1, 'FAIL: driver does not read exactly its trip';
  assert (select count(*) from storage.objects) = 1, 'FAIL: driver does not read exactly its evidence';
  assert (select count(*) from profiles) = 1, 'FAIL: driver reads other profiles';
  update profiles set role = 'operaciones' where id = auth.uid();
  assert (select role from profiles where id = auth.uid()) = 'conductor', 'FAIL: driver changed its own role';
end $$;

\echo 'inactive driver'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
do $$
begin
  assert app_role() is null, 'FAIL: inactive driver keeps a role';
  assert (select count(*) from trips) = 0, 'FAIL: inactive driver reads trips';
  assert (select count(*) from drivers) = 0, 'FAIL: inactive driver reads drivers';
  assert (select count(*) from storage.objects) = 0, 'FAIL: inactive driver reads evidence';
  begin
    insert into incidents (trip_id, type, created_by)
    values ('00000000-0000-0000-0000-0000000000d2', 'test', auth.uid());
    raise exception 'FAIL: inactive driver reported an incident';
  exception
    when insufficient_privilege then null;
  end;
end $$;

\echo 'temporary tables cannot shadow profiles'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
create temp table profiles (id uuid, role public.user_role, client_id uuid, active boolean);
insert into pg_temp.profiles values (
  '00000000-0000-0000-0000-00000000000e', 'operaciones', '00000000-0000-0000-0000-0000000000c1', true);
do $$
begin
  assert app_role() is null, 'FAIL: a temporary table grants a role';
  assert app_client_id() is null, 'FAIL: a temporary table grants an organization';
end $$;
drop table pg_temp.profiles;

\echo 'account without profile'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
do $$
begin
  assert app_role() is null, 'FAIL: account without profile has a role';
  assert (select count(*) from profiles) = 0, 'FAIL: account without profile reads profiles';
  assert (select count(*) from transport_requests) = 0, 'FAIL: account without profile reads requests';
  assert (select count(*) from storage.objects) = 0, 'FAIL: account without profile reads evidence';
  begin
    insert into profiles (id, full_name, role) values (auth.uid(), 'Self', 'operaciones');
    raise exception 'FAIL: account created its own profile';
  exception
    when insufficient_privilege then null;
  end;
end $$;

\echo 'active operations'
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
do $$
begin
  assert (select count(*) from profiles) = 6, 'FAIL: operations cannot read every profile';
end $$;

rollback;
\echo 'ALL PROFILE CHECKS PASSED'
