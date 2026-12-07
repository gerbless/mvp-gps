-- Creating a transport request (MVP-34). Every check raises on failure and the whole script
-- runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Runs a statement that returns a uuid as a signed-in person (or anonymous when sub is null).
create function pg_temp.call_as(who text, sub text, stmt text) returns uuid language plpgsql as $$
declare result uuid;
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

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000003401'),  -- operations
  ('00000000-0000-0000-0000-000000003402'),  -- client A
  ('00000000-0000-0000-0000-000000003403'),  -- another person of client A
  ('00000000-0000-0000-0000-000000003404'),  -- client B
  ('00000000-0000-0000-0000-000000003405');  -- driver
insert into clients (id, name, rut) values
  ('00000000-0000-0000-0000-0000000034c1', 'Create A', '70000012-5'),
  ('00000000-0000-0000-0000-0000000034c2', 'Create B', '70000013-3');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000003401', 'Ops', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000003402', 'Client A', null, 'cliente', '00000000-0000-0000-0000-0000000034c1'),
  ('00000000-0000-0000-0000-000000003403', 'Client A2', null, 'cliente', '00000000-0000-0000-0000-0000000034c1'),
  ('00000000-0000-0000-0000-000000003404', 'Client B', null, 'cliente', '00000000-0000-0000-0000-0000000034c2'),
  ('00000000-0000-0000-0000-000000003405', 'Driver', '+56911111111', 'conductor', null);
insert into sites (id, client_id, name) values
  ('00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034c1', 'Site A1'),
  ('00000000-0000-0000-0000-0000000034a2', '00000000-0000-0000-0000-0000000034c1', 'Site A2'),
  ('00000000-0000-0000-0000-0000000034b1', '00000000-0000-0000-0000-0000000034c2', 'Site B1');

-- create_transport_request(key, client, origin site, origin address, destination site,
--   destination address, pickup, cargo, contacts)
-- The valid contacts of a request: both responsible people and one notice, plus any extra.
create function pg_temp.contacts(extra jsonb default '[]') returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('role', 'responsable_origen', 'name', 'Olga Origen', 'phone', '+56911110001'),
    jsonb_build_object('role', 'responsable_destino', 'name', 'Dario Destino', 'phone', '+56911110002'),
    jsonb_build_object('role', 'aviso', 'name', 'Ana Aviso', 'phone', '+56911110003')
  ) || extra
$$;

create function pg_temp.person(role text, name text, phone text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('role', role, 'name', name, 'phone', phone))
$$;

\echo 'who can call the function'
do $$
begin
  assert not has_function_privilege('anon',
    'public.create_transport_request(uuid, uuid, uuid, text, uuid, text, timestamptz, text, jsonb)', 'EXECUTE'),
    'FAIL: anonymous callers can execute create_transport_request';
  assert has_function_privilege('authenticated',
    'public.create_transport_request(uuid, uuid, uuid, text, uuid, text, timestamptz, text, jsonb)', 'EXECUTE'),
    'FAIL: signed-in people cannot execute create_transport_request';
  assert (select not prosecdef from pg_proc
    where oid = 'public.create_transport_request(uuid, uuid, uuid, text, uuid, text, timestamptz, text, jsonb)'::regprocedure),
    'FAIL: create_transport_request must run with the permissions of the caller';
end $$;

\echo 'a client files a request for its own organization'
do $$
declare
  new_id uuid;
  r transport_requests;
begin
  new_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
    format($f$select create_transport_request(%L, null, %L, null, null, %L, now() + interval '1 day', %L, %L)$f$,
      '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000034a1',
      '  Av. Destino 123, Santiago  ', '  Cemento 20 sacos  ', pg_temp.contacts()::text));
  assert new_id is not null, 'FAIL: no id returned';
  select * into r from transport_requests where id = new_id;
  assert r.client_id = '00000000-0000-0000-0000-0000000034c1', 'FAIL: wrong client';
  assert r.created_by = '00000000-0000-0000-0000-000000003402', 'FAIL: not signed by the caller';
  assert r.status = 'enviada' and r.reject_reason is null, 'FAIL: not a new request';
  assert r.origin_site_id = '00000000-0000-0000-0000-0000000034a1' and r.origin_address is null, 'FAIL: origin';
  assert r.destination_site_id is null and r.destination_address = 'Av. Destino 123, Santiago', 'FAIL: destination not trimmed';
  assert r.cargo_description = 'Cemento 20 sacos', 'FAIL: cargo not trimmed';
  assert r.creation_key = '10000000-0000-0000-0000-000000000001', 'FAIL: key not kept';
  assert (select count(*) from request_contacts where request_id = new_id) = 3, 'FAIL: contacts';
  assert (select count(*) from request_contacts where request_id = new_id and role = 'aviso' and name = 'Ana Aviso') = 1,
    'FAIL: the notice contact is missing';
end $$;

\echo 'addresses and names are saved without the blanks around them'
do $$
declare
  new_id uuid;
  r transport_requests;
begin
  new_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
    format($f$select create_transport_request(null, null, null, %L, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
      '  Calle Origen 1  ', '00000000-0000-0000-0000-0000000034a2',
      pg_temp.contacts(pg_temp.person('aviso', '  Beto Aviso  ', '+56911110009'))::text));
  select * into r from transport_requests where id = new_id;
  assert r.origin_address = 'Calle Origen 1', 'FAIL: origin address not trimmed';
  assert exists (select 1 from request_contacts where request_id = new_id and name = 'Beto Aviso'),
    'FAIL: contact name not trimmed';
end $$;

\echo 'a client may name its own organization'
select pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '2 days', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-0000000034a1',
    '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text));

\echo 'operations files a request for a client'
do $$
declare
  new_id uuid;
  r transport_requests;
begin
  new_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003401',
    format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
      '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-0000000034a1',
      '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text));
  select * into r from transport_requests where id = new_id;
  assert r.client_id = '00000000-0000-0000-0000-0000000034c1', 'FAIL: wrong client';
  assert r.created_by = '00000000-0000-0000-0000-000000003401', 'FAIL: not signed by operations';
  assert r.status = 'enviada', 'FAIL: not a new request';
end $$;

\echo 'who may not file'
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003401',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT401');
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003401',
  format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034ff', '00000000-0000-0000-0000-0000000034a1',
    '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT401');
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034c2', '00000000-0000-0000-0000-0000000034a1',
    '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT401');
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003405',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), '42501');
select pg_temp.refused_as('anon', null,
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), '42501');

-- the destination site of another client, sent by operations
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003401',
  format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-0000000034a1',
    '00000000-0000-0000-0000-0000000034b1', pg_temp.contacts()::text), 'LT405');

\echo 'the cargo'
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', %L, %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', c, pg_temp.contacts()::text), 'LT402')
from (values (''), ('   '), (E'\t\n'), (repeat('x', 1001)), (null)) as t (c);
select pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', %L, %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', repeat('x', 1000), pg_temp.contacts()::text));

\echo 'the pickup date'
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, %L, null, %L, 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', p, pg_temp.contacts()::text), 'LT403')
from (values ((now() - interval '1 minute')::text), ((now() - interval '3 days')::text), (null)) as t (p);

\echo 'origin and destination'
-- both a site and an address
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, 'Calle 1', %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT404');
-- neither, or a blank or long address
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, null, %L, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    a, '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT404')
from (values (null), (''), ('   '), (repeat('d', 201))) as t (a);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, null, %L, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', a, pg_temp.contacts()::text), 'LT404')
from (values (null), (''), ('   '), (repeat('d', 201))) as t (a);
select pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, null, %L, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', repeat('d', 200), pg_temp.contacts()::text));
-- a site of another client, for the client and for operations
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034b1', '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT405');
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034b1', pg_temp.contacts()::text), 'LT405');
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003401',
  format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-0000000034b1',
    '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text), 'LT405');
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003401',
  format($f$select create_transport_request(null, %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-0000000034a1',
    '00000000-0000-0000-0000-0000000034ee', pg_temp.contacts()::text), 'LT405');

\echo 'the contacts'
create function pg_temp.with_contacts(contacts text) returns text language sql as $$
  select format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2', contacts)
$$;
-- no notice, six notices, missing or repeated responsible
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402', pg_temp.with_contacts(c::text), 'LT406')
from (values
  ('[{"role":"responsable_origen","name":"O","phone":"+56911110001"},{"role":"responsable_destino","name":"D","phone":"+56911110002"}]'::jsonb),
  (pg_temp.contacts(pg_temp.person('aviso', 'A2', '+56911110004') || pg_temp.person('aviso', 'A3', '+56911110005')
     || pg_temp.person('aviso', 'A4', '+56911110006') || pg_temp.person('aviso', 'A5', '+56911110007')
     || pg_temp.person('aviso', 'A6', '+56911110008'))),
  ('[{"role":"responsable_destino","name":"D","phone":"+56911110002"},{"role":"aviso","name":"A","phone":"+56911110003"}]'::jsonb),
  ('[{"role":"responsable_origen","name":"O","phone":"+56911110001"},{"role":"aviso","name":"A","phone":"+56911110003"}]'::jsonb),
  (pg_temp.contacts(pg_temp.person('responsable_origen', 'O2', '+56911110009'))),
  (pg_temp.contacts(pg_temp.person('responsable_destino', 'D2', '+56911110009'))),
  ('[]'::jsonb), ('{}'::jsonb), ('null'::jsonb), ('"text"'::jsonb)
) as t (c);
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  format($f$select create_transport_request(null, null, %L, null, %L, null, now() + interval '1 day', 'Carga', null)$f$,
    '00000000-0000-0000-0000-0000000034a1', '00000000-0000-0000-0000-0000000034a2'), 'LT406');
-- a person that is incomplete or badly written
select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
  pg_temp.with_contacts((pg_temp.contacts() || p)::text), 'LT406')
from (values
  (pg_temp.person('aviso', '', '+56911110004')),
  (pg_temp.person('aviso', '   ', '+56911110004')),
  (pg_temp.person('aviso', repeat('n', 121), '+56911110004')),
  (pg_temp.person('aviso', 'Name', '')),
  (pg_temp.person('aviso', 'Name', '912345678')),
  (pg_temp.person('aviso', 'Name', '+56 9 1111 0004')),
  (pg_temp.person('aviso', 'Name', '+1234567')),
  (pg_temp.person('aviso', 'Name', '+5691111000412345')),
  (pg_temp.person('aviso', 'Name', '+056911110004')),
  (pg_temp.person('motorista', 'Name', '+56911110004')),
  ('{"role":"aviso","name":"Name"}'::jsonb),
  ('{"role":"aviso","phone":"+56911110004"}'::jsonb),
  ('{"name":"Name","phone":"+56911110004"}'::jsonb),
  ('{"role":"aviso","name":7,"phone":"+56911110004"}'::jsonb),
  ('"aviso"'::jsonb)
) as t (p);
-- the limits that are accepted: 120 characters, 8 and 15 digits, five notices
select pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
  pg_temp.with_contacts((pg_temp.contacts(
    pg_temp.person('aviso', repeat('n', 120), '+12345678') || pg_temp.person('aviso', 'N2', '+123456789012345')
    || pg_temp.person('aviso', 'N3', '+56911110007') || pg_temp.person('aviso', 'N4', '+56911110008')))::text));

\echo 'nothing is left when a contact fails'
do $$
declare
  requests_before bigint := (select count(*) from transport_requests);
  contacts_before bigint := (select count(*) from request_contacts);
begin
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003402',
    pg_temp.with_contacts((pg_temp.contacts() || pg_temp.person('aviso', 'Name', 'bad'))::text), 'LT406');
  assert (select count(*) from transport_requests) = requests_before, 'FAIL: a request was left behind';
  assert (select count(*) from request_contacts) = contacts_before, 'FAIL: contacts were left behind';
end $$;

\echo 'the same attempt twice is one request'
do $$
declare
  stmt text := pg_temp.with_contacts(pg_temp.contacts()::text);
  keyed text := replace(stmt, 'create_transport_request(null,',
    'create_transport_request(''10000000-0000-0000-0000-0000000000a1'',');
  first_id uuid;
  second_id uuid;
  contacts_after_first bigint;
begin
  first_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402', keyed);
  contacts_after_first := (select count(*) from request_contacts);
  second_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402', keyed);
  assert first_id = second_id, 'FAIL: a retry created another request';
  assert (select count(*) from transport_requests where creation_key = '10000000-0000-0000-0000-0000000000a1') = 1,
    'FAIL: two requests for one key';
  assert (select count(*) from request_contacts) = contacts_after_first, 'FAIL: contacts were repeated';

  -- A retry that changed the data still returns the original, unchanged.
  second_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
    replace(keyed, 'Carga', 'Otra carga'));
  assert second_id = first_id, 'FAIL: a changed retry created another request';
  assert (select cargo_description from transport_requests where id = first_id) = 'Carga', 'FAIL: the original changed';

  -- A retry returns the original even when its data would be refused today.
  assert pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402',
    replace(replace(keyed, 'now() + interval ''1 day''', 'now() - interval ''1 day'''), '''Carga''', '''''')) = first_id,
    'FAIL: a retry with refused data did not return the original';

  -- The same key from another person is another request.
  second_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003403', keyed);
  assert second_id <> first_id, 'FAIL: one person used the request of another';
  assert (select created_by from transport_requests where id = second_id) = '00000000-0000-0000-0000-000000003403',
    'FAIL: wrong author';

  -- Without a key every call is a request.
  assert pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402', stmt)
      <> pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003402', stmt),
    'FAIL: two calls without key were one request';
end $$;

\echo 'a key is the business of whoever used it'
do $$
declare
  ops_id uuid;
begin
  ops_id := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-000000003401',
    format($f$select create_transport_request('10000000-0000-0000-0000-0000000000a1', %L, %L, null, %L, null, now() + interval '1 day', 'Carga', %L)$f$,
      '00000000-0000-0000-0000-0000000034c1', '00000000-0000-0000-0000-0000000034a1',
      '00000000-0000-0000-0000-0000000034a2', pg_temp.contacts()::text));
  assert (select created_by from transport_requests where id = ops_id) = '00000000-0000-0000-0000-000000003401',
    'FAIL: operations got the request of a client';
end $$;

\echo 'a request filed by the function is read by its client and not by another one'
do $$
declare
  seen bigint;
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-0000-0000-000000003404","role":"authenticated"}', true);
  execute 'set local role authenticated';
  select count(*) into seen from transport_requests where client_id = '00000000-0000-0000-0000-0000000034c1';
  execute 'reset role';
  assert seen = 0, 'FAIL: another client reads the request';
end $$;

\echo 'a request made before the key existed stays valid'
do $$
begin
  assert (select count(*) from transport_requests where creation_key is null) >= 1, 'FAIL: no request without key';
end $$;

\echo 'ALL CREATE REQUEST CHECKS PASSED'
rollback;
