-- Chilean RUT of a client, the site that never changes client and the organization created by an
-- invitation (MVP-30). Every check raises on failure and the script runs in a transaction that is
-- rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

create function pg_temp.uid(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-' || lpad((310000 + n)::text, 12, '0'))::uuid
$$;

-- Runs a statement as a database role with a signed-in person (or none); returns 'ok' or the SQLSTATE.
create function pg_temp.run_as(who text, sub uuid, stmt text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims',
    case when sub is null then json_build_object('role', who)::text
         else json_build_object('sub', sub, 'role', who)::text end, true);
  execute 'set local role ' || who;
  begin
    execute stmt;
    r := 'ok';
  exception when others then
    r := sqlstate;
  end;
  execute 'reset role';
  return r;
end $$;

-- =====================================================================
\echo 'the RUT formats that are valid, and the form they are stored in'
-- =====================================================================
do $$
declare
  c record;
begin
  for c in select * from (values
    ('76000000-0',      '76000000-0'),
    ('76.000.000-0',    '76000000-0'),
    (' 76.000.000-0 ',  '76000000-0'),
    ('12345678-5',      '12345678-5'),
    ('12.345.678-5',    '12345678-5'),
    ('1000000-9',       '1000000-9'),
    ('1.000.000-9',     '1000000-9'),
    ('7654321-6',       '7654321-6'),
    ('99999999-9',      '99999999-9'),
    ('20000003-K',      '20000003-K'),
    ('20000003-k',      '20000003-K'),
    ('20.000.003-k',    '20000003-K'),
    ('7000004-0',       '7000004-0'),
    ('7000013-K',       '7000013-K')
  ) as t(given, canonical)
  loop
    assert is_valid_rut(c.given), 'FAIL: valid RUT refused: ' || c.given;
    assert canonical_rut(c.given) = c.canonical, 'FAIL: wrong canonical form for ' || c.given;
  end loop;
end $$;

\echo 'the RUT formats that are not valid'
do $$
declare
  c text;
begin
  foreach c in array array[
    '76000000-1',      -- wrong check digit
    '76000000-K',      -- K where the digit is 0
    '20000003-0',      -- 0 where the digit is K
    '12345678-4',
    '760000000',       -- no hyphen
    '76.000.000',
    '999999-9',        -- body of 6 digits
    '6000000-0',
    '100000000-9',     -- body of 9 digits
    '100000-4',        -- right check digit, body of 6 digits
    '999999-K',
    '100000000-7',     -- right check digit, body of 9 digits
    '999999999-6',
    '176000000-7',
    '76000000-00',     -- two check digits
    '76000000-',       -- no check digit
    '-0',
    '7600A000-0',      -- letter in the body
    '76-000-000-0',    -- hyphen inside the body
    '76000000--0',
    '76000000-X',      -- X is not a check digit
    '76 000 000 - 0',  -- spaces around the hyphen
    '',
    '   ',
    E'\t\n',
    'abc',
    '76000000-0; drop table clients',
    '٧٦٠٠٠٠٠٠-0'       -- digits of another alphabet
  ] loop
    assert not is_valid_rut(c), 'FAIL: invalid RUT accepted: ' || c;
    assert canonical_rut(c) is null, 'FAIL: an invalid RUT got a canonical form: ' || c;
  end loop;
  assert not is_valid_rut(null), 'FAIL: null counted as a valid RUT';
  assert canonical_rut(null) is null, 'FAIL: null got a canonical form';
end $$;

-- =====================================================================
\echo 'a client has a valid RUT, whatever way it is written'
-- =====================================================================
insert into auth.users (id) select pg_temp.uid(n) from generate_series(1, 4) n;
insert into profiles (id, full_name, phone, role, client_id, active) values
  (pg_temp.uid(1), 'Ops', null, 'operaciones', null, true);

do $$
declare
  c uuid;
  base text := 'insert into clients (name, rut) values (%L, %L)';
begin
  assert pg_temp.run_as('postgres', null, 'insert into clients (name) values (''No RUT'')') = '23502',
    'FAIL: a client without RUT was accepted';
  assert pg_temp.run_as('postgres', null, format(base, 'Null RUT', null)) = '23502',
    'FAIL: a client with a null RUT was accepted';
  assert pg_temp.run_as('postgres', null, format(base, 'Blank RUT', '   ')) = '23514',
    'FAIL: a client with a blank RUT was accepted';
  assert pg_temp.run_as('postgres', null, format(base, 'Empty RUT', '')) = '23514',
    'FAIL: a client with an empty RUT was accepted';
  assert pg_temp.run_as('postgres', null, format(base, 'Bad digit', '76000000-1')) = '23514',
    'FAIL: a client with a wrong check digit was accepted';
  assert pg_temp.run_as('postgres', null, format(base, 'No hyphen', '760000000')) = '23514',
    'FAIL: a client with a RUT without hyphen was accepted';

  insert into clients (name, rut) values ('Dotted', '12.345.678-5') returning id into c;
  assert (select rut from clients where id = c) = '12345678-5', 'FAIL: the RUT was not stored in canonical form';
  insert into clients (name, rut) values ('Lower K', ' 20.000.003-k ') returning id into c;
  assert (select rut from clients where id = c) = '20000003-K', 'FAIL: a lowercase K was not stored as K';

  -- editing keeps the rule
  assert pg_temp.run_as('postgres', null, format('update clients set rut = null where id = %L', c)) = '23502',
    'FAIL: an edit removed the RUT';
  assert pg_temp.run_as('postgres', null, format('update clients set rut = %L where id = %L', '  ', c)) = '23514',
    'FAIL: an edit blanked the RUT';
  assert pg_temp.run_as('postgres', null, format('update clients set rut = %L where id = %L', '76000000-9', c)) = '23514',
    'FAIL: an edit set an invalid RUT';
  assert (select rut from clients where id = c) = '20000003-K', 'FAIL: a refused edit changed the RUT';
  assert pg_temp.run_as('postgres', null, format('update clients set rut = %L where id = %L', '76.000.000-0', c)) = 'ok',
    'FAIL: an edit to a valid RUT was refused';
  assert (select rut from clients where id = c) = '76000000-0', 'FAIL: an edited RUT was not canonical';
  assert pg_temp.run_as('postgres', null, format('update clients set name = %L where id = %L', 'Renamed', c)) = 'ok',
    'FAIL: renaming a client was refused';

  -- the constraint holds on its own when the trigger does not run
  alter table clients disable trigger clients_normalize_rut;
  assert pg_temp.run_as('postgres', null, format(base, 'Dotted without trigger', '76.000.000-0')) = '23514',
    'FAIL: the constraint accepted a RUT that is not canonical';
  assert pg_temp.run_as('postgres', null, format(base, 'Valid without trigger', '76000000-0')) = 'ok',
    'FAIL: the constraint refused a canonical RUT';
  alter table clients enable trigger clients_normalize_rut;
end $$;

\echo 'operations writes through the API, and nobody else does'
do $$
declare
  base text := 'insert into clients (name, rut) values (%L, %L)';
begin
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format(base, 'Ops client', '11.111.111-1')) = 'ok',
    'FAIL: operations could not create a client';
  assert (select rut from clients where name = 'Ops client') = '11111111-1', 'FAIL: the API stored another form';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format(base, 'Ops bad', '11.111.111-2')) = '23514',
    'FAIL: operations created a client with an invalid RUT';
  assert pg_temp.run_as('authenticated', pg_temp.uid(2), format(base, 'No profile', '22.222.222-2')) = '42501',
    'FAIL: a person without a profile created a client';
  assert pg_temp.run_as('anon', null, format(base, 'Anon', '22.222.222-2')) = '42501',
    'FAIL: anon created a client';
  assert not has_function_privilege('anon', 'public.is_valid_rut(text)', 'EXECUTE'), 'FAIL: anon runs is_valid_rut';
  assert not has_function_privilege('anon', 'public.canonical_rut(text)', 'EXECUTE'), 'FAIL: anon runs canonical_rut';
  assert has_function_privilege('authenticated', 'public.is_valid_rut(text)', 'EXECUTE'), 'FAIL: signed-in people cannot run is_valid_rut';
  assert has_function_privilege('authenticated', 'public.canonical_rut(text)', 'EXECUTE'), 'FAIL: signed-in people cannot run canonical_rut';
  assert has_function_privilege('service_role', 'public.is_valid_rut(text)', 'EXECUTE'), 'FAIL: the server cannot run is_valid_rut';
  assert has_function_privilege('service_role', 'public.canonical_rut(text)', 'EXECUTE'), 'FAIL: the server cannot run canonical_rut';
  assert not has_function_privilege('anon', 'public.guard_site_client()', 'EXECUTE')
     and not has_function_privilege('authenticated', 'public.guard_site_client()', 'EXECUTE')
     and not has_function_privilege('service_role', 'public.guard_site_client()', 'EXECUTE'),
    'FAIL: guard_site_client is callable from the API';
  assert not has_function_privilege('anon', 'public.normalize_client_rut()', 'EXECUTE')
     and not has_function_privilege('authenticated', 'public.normalize_client_rut()', 'EXECUTE')
     and not has_function_privilege('service_role', 'public.normalize_client_rut()', 'EXECUTE'),
    'FAIL: normalize_client_rut is callable from the API';
end $$;

-- =====================================================================
\echo 'a site never changes client'
-- =====================================================================
do $$
declare
  a uuid; b uuid; s uuid;
begin
  insert into clients (name, rut) values ('Site owner', '33.333.333-3') returning id into a;
  insert into clients (name, rut) values ('Other owner', '44.444.444-4') returning id into b;
  insert into sites (client_id, name, address, lat, lng) values (a, 'Warehouse', 'Calle 1', -33.4, -70.6) returning id into s;

  assert pg_temp.run_as('postgres', null, format('update sites set client_id = %L where id = %L', b, s)) = 'LT317',
    'FAIL: a site changed client';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format('update sites set client_id = %L where id = %L', b, s)) = 'LT317',
    'FAIL: operations moved a site to another client';
  assert (select client_id from sites where id = s) = a, 'FAIL: a refused move changed the client';
  assert pg_temp.run_as('postgres', null, format('update sites set client_id = client_id where id = %L', s)) = 'ok',
    'FAIL: rewriting the same client was refused';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1),
    format($q$update sites set name = 'Renamed', address = 'Calle 2', lat = null, lng = null where id = %L$q$, s)) = 'ok',
    'FAIL: editing the data of a site was refused';
  assert (select name from sites where id = s) = 'Renamed', 'FAIL: the edit did not apply';
  assert pg_temp.run_as('postgres', null, format($q$update sites set client_id = %L, name = 'Both' where id = %L$q$, b, s)) = 'LT317',
    'FAIL: a move together with an edit was accepted';
  assert (select name from sites where id = s) = 'Renamed', 'FAIL: a refused statement changed other data';
end $$;

-- =====================================================================
\echo 'an organization created by an invitation needs a valid RUT'
-- =====================================================================
do $$
declare
  org uuid;
  call text := 'select onboard_user_records(%L, ''Person'', ''cliente'', null, null, %L, %L)';
begin
  assert pg_temp.run_as('postgres', null, format(call, pg_temp.uid(3), 'New org', null)) = '22023',
    'FAIL: an organization without RUT was created';
  assert pg_temp.run_as('postgres', null, format(call, pg_temp.uid(3), 'New org', '  ')) = '22023',
    'FAIL: an organization with a blank RUT was created';
  assert pg_temp.run_as('postgres', null, format(call, pg_temp.uid(3), 'New org', '76000000-1')) = '22023',
    'FAIL: an organization with an invalid RUT was created';
  assert not exists (select 1 from clients where name = 'New org'), 'FAIL: a refused call left an organization';
  assert not exists (select 1 from profiles where id = pg_temp.uid(3)), 'FAIL: a refused call left a profile';

  select onboard_user_records(pg_temp.uid(3), 'Person', 'cliente', null, null, 'New org', '76.000.000-0') into org;
  assert (select rut from clients where id = org) = '76000000-0', 'FAIL: the invited organization has another RUT form';
  assert (select client_id from profiles where id = pg_temp.uid(3)) = org, 'FAIL: the profile is not in the new organization';

  -- joining an existing organization needs no RUT
  select onboard_user_records(pg_temp.uid(4), 'Second', 'cliente', null, org, null, null) into org;
  assert (select count(*) from clients where name = 'New org') = 1, 'FAIL: joining an organization created another one';
end $$;

\echo 'ALL CLIENT RUT CHECKS PASSED'
rollback;
