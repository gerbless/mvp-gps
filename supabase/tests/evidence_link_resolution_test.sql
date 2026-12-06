-- Public evidence link resolution (MVP-28). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000002881'), ('00000000-0000-0000-0000-000000002882'),
  ('00000000-0000-0000-0000-000000002883');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000028e1', 'Link Org', '70000003-6');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000002881', 'Ops', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000002882', 'Client', null, 'cliente', '00000000-0000-0000-0000-0000000028e1'),
  ('00000000-0000-0000-0000-000000002883', 'Driver', '+56911110051', 'conductor', null);
insert into drivers (id) values ('00000000-0000-0000-0000-000000002883');
insert into vehicles (id, plate) values ('00000000-0000-0000-0000-0000000028f1', 'LNK001');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000028f2', '00000000-0000-0000-0000-0000000028e1', '00000000-0000-0000-0000-000000002882', now(), 'L');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-0000000028f3', '00000000-0000-0000-0000-0000000028f2', '00000000-0000-0000-0000-0000000028e1',
   '00000000-0000-0000-0000-000000002883', '00000000-0000-0000-0000-0000000028f1', 'asignado'),
  ('00000000-0000-0000-0000-0000000028f4', '00000000-0000-0000-0000-0000000028f2', '00000000-0000-0000-0000-0000000028e1',
   '00000000-0000-0000-0000-000000002883', '00000000-0000-0000-0000-0000000028f1', 'asignado'),
  ('00000000-0000-0000-0000-0000000028f5', '00000000-0000-0000-0000-0000000028f2', '00000000-0000-0000-0000-0000000028e1',
   '00000000-0000-0000-0000-000000002883', '00000000-0000-0000-0000-0000000028f1', 'asignado');
insert into evidence (id, trip_id, stage, kind, storage_path, signer_name, file_hash, created_by, created_at) values
  ('00000000-0000-0000-0000-0000000028a1', '00000000-0000-0000-0000-0000000028f3', 'entrega', 'documento', 'one/2.pdf', 'Signer', repeat('e', 64),
   '00000000-0000-0000-0000-000000002883', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-0000000028a2', '00000000-0000-0000-0000-0000000028f3', 'salida', 'foto', 'one/1.jpg', null, null,
   '00000000-0000-0000-0000-000000002883', now() - interval '2 hour'),
  ('00000000-0000-0000-0000-0000000028a3', '00000000-0000-0000-0000-0000000028f4', 'salida', 'foto', 'two/1.jpg', null, null,
   '00000000-0000-0000-0000-000000002883', now());
-- trip f3: valid; f4: valid, other trip; f5: valid without evidence
insert into evidence_links (id, trip_id, token_hash, expires_at, revoked_at) values
  ('00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028f3', repeat('1', 64), now() + interval '1 day', null),
  ('00000000-0000-0000-0000-0000000028b2', '00000000-0000-0000-0000-0000000028f4', repeat('2', 64), now() + interval '1 day', null),
  ('00000000-0000-0000-0000-0000000028b3', '00000000-0000-0000-0000-0000000028f5', repeat('3', 64), now() + interval '1 day', null);
-- The table keeps no history, so rows come back in insertion order unless the function sorts
-- them: rewrite the dates (as the owner, past the immutability trigger) so the older row is
-- stored after the newer one.
alter table evidence disable trigger user;
update evidence set created_at = now() - interval '1 hour' where id = '00000000-0000-0000-0000-0000000028a1';
update evidence set created_at = now() - interval '2 hour' where id = '00000000-0000-0000-0000-0000000028a2';
alter table evidence enable trigger user;
-- A link starts valid, so one that expires is given a very short life and a revoked one is
-- revoked afterwards, as the table's rules require.
insert into evidence_links (id, trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000028b4', '00000000-0000-0000-0000-0000000028f3', repeat('4', 64), clock_timestamp() + interval '200 milliseconds'),
  ('00000000-0000-0000-0000-0000000028b5', '00000000-0000-0000-0000-0000000028f3', repeat('5', 64), now() + interval '1 day');
update evidence_links set revoked_at = now() where id = '00000000-0000-0000-0000-0000000028b5';

create function pg_temp.resolve_as(who text, sub text, token text)
returns table (trip_code text, evidence_id uuid, stage evidence_stage, kind evidence_kind, storage_path text, created_at timestamptz)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when sub is null then json_build_object('role', who)::text
         else json_build_object('sub', sub, 'role', who)::text end, true);
  execute 'set local role ' || who;
  return query select * from public.resolve_evidence_link(token);
  execute 'reset role';
exception when others then
  execute 'reset role';
  raise;
end $$;

\echo 'who can call the resolver'
do $$
begin
  assert has_function_privilege('service_role', 'public.resolve_evidence_link(text)', 'EXECUTE'),
    'FAIL: the server cannot execute the resolver';
  assert not has_function_privilege('anon', 'public.resolve_evidence_link(text)', 'EXECUTE'),
    'FAIL: anonymous callers can execute the resolver';
  assert not has_function_privilege('authenticated', 'public.resolve_evidence_link(text)', 'EXECUTE'),
    'FAIL: signed-in people can execute the resolver';
end $$;

\echo 'the result has no personal or location data'
do $$
begin
  assert (select proargnames from pg_proc where oid = 'public.resolve_evidence_link(text)'::regprocedure)
    = array['p_token_hash', 'trip_code', 'evidence_id', 'stage', 'kind', 'storage_path', 'created_at'],
    'FAIL: the resolver returns other columns';
end $$;

\echo 'a valid link returns its trip evidence, oldest first'
do $$
declare r record; n int := 0; prev timestamptz;
begin
  for r in select * from pg_temp.resolve_as('service_role', null, repeat('1', 64)) loop
    n := n + 1;
    assert r.trip_code = (select code from trips where id = '00000000-0000-0000-0000-0000000028f3'), 'FAIL: wrong trip code';
    assert r.evidence_id in ('00000000-0000-0000-0000-0000000028a1', '00000000-0000-0000-0000-0000000028a2'),
      'FAIL: evidence of another trip';
    assert prev is null or r.created_at >= prev, 'FAIL: evidence not ordered by date';
    prev := r.created_at;
  end loop;
  assert n = 2, 'FAIL: expected two evidence rows, got ' || n;
end $$;

\echo 'another link only returns its own trip'
do $$
begin
  assert (select count(*) from pg_temp.resolve_as('service_role', null, repeat('2', 64))
    where evidence_id = '00000000-0000-0000-0000-0000000028a3') = 1, 'FAIL: link two lost its evidence';
  assert (select count(*) from pg_temp.resolve_as('service_role', null, repeat('2', 64))) = 1,
    'FAIL: link two returns evidence of another trip';
end $$;

\echo 'a link that is not valid returns nothing and records nothing'
do $$
declare before bigint := (select count(*) from link_accesses);
begin
  assert (select count(*) from pg_temp.resolve_as('service_role', null, repeat('9', 64))) = 0, 'FAIL: unknown hash resolved';
  assert (select count(*) from pg_temp.resolve_as('service_role', null, repeat('5', 64))) = 0, 'FAIL: revoked link resolved';
  assert (select count(*) from pg_temp.resolve_as('service_role', null, 'not a hash')) = 0, 'FAIL: malformed hash resolved';
  assert (select count(*) from pg_temp.resolve_as('service_role', null, null)) = 0, 'FAIL: null hash resolved';
  assert (select count(*) from link_accesses) = before, 'FAIL: an invalid link recorded an access';
end $$;

\echo 'an expired link returns nothing and records nothing'
do $$
declare before bigint;
begin
  perform pg_sleep(0.4);
  before := (select count(*) from link_accesses);
  assert (select count(*) from pg_temp.resolve_as('service_role', null, repeat('4', 64))) = 0, 'FAIL: expired link resolved';
  assert (select count(*) from link_accesses) = before, 'FAIL: an expired link recorded an access';
end $$;

\echo 'every valid resolution records one access, also without evidence'
do $$
declare
  before bigint := (select count(*) from link_accesses);
  before_one bigint := (select count(*) from link_accesses where link_id = '00000000-0000-0000-0000-0000000028b1');
begin
  perform count(*) from pg_temp.resolve_as('service_role', null, repeat('1', 64));
  perform count(*) from pg_temp.resolve_as('service_role', null, repeat('1', 64));
  assert (select count(*) from link_accesses where link_id = '00000000-0000-0000-0000-0000000028b1') = before_one + 2,
    'FAIL: two resolutions did not record two accesses';
  assert (select count(*) from pg_temp.resolve_as('service_role', null, repeat('3', 64))) = 0,
    'FAIL: a trip without evidence returned rows';
  assert (select count(*) from link_accesses where link_id = '00000000-0000-0000-0000-0000000028b3') = 1,
    'FAIL: a link without evidence recorded no access';
  assert (select count(*) from link_accesses) = before + 3, 'FAIL: unexpected number of accesses';
end $$;

\echo 'signed-in people and anonymous callers are refused'
do $$
begin
  begin
    perform * from pg_temp.resolve_as('anon', null, repeat('1', 64));
    raise exception 'FAIL: anon resolved a link';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from pg_temp.resolve_as('authenticated', '00000000-0000-0000-0000-000000002881', repeat('1', 64));
    raise exception 'FAIL: operations resolved a link';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from pg_temp.resolve_as('authenticated', '00000000-0000-0000-0000-000000002882', repeat('1', 64));
    raise exception 'FAIL: a client resolved a link';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from pg_temp.resolve_as('authenticated', '00000000-0000-0000-0000-000000002883', repeat('1', 64));
    raise exception 'FAIL: a driver resolved a link';
  exception when insufficient_privilege then null;
  end;
end $$;

\echo 'ALL EVIDENCE LINK RESOLUTION CHECKS PASSED'
rollback;
