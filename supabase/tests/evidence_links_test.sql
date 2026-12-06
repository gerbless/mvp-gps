-- Evidence links (MVP-26). Every check raises on failure and the whole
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

create function pg_temp.hash(n int) returns text language sql as
  $$ select lpad(to_hex(n), 64, 'a') $$;

insert into auth.users (id) values ('00000000-0000-0000-0000-000000002901');
insert into profiles (id, full_name, phone, role)
  values ('00000000-0000-0000-0000-000000002901', 'Ops', null, 'operaciones');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000029c1', 'Link Org', '70000004-4');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('00000000-0000-0000-0000-0000000029b1', '00000000-0000-0000-0000-0000000029c1',
          '00000000-0000-0000-0000-000000002901', now(), 'Carga');
insert into trips (id, request_id, client_id) values
  ('00000000-0000-0000-0000-0000000029d1', '00000000-0000-0000-0000-0000000029b1',
   '00000000-0000-0000-0000-0000000029c1'),
  ('00000000-0000-0000-0000-0000000029d2', '00000000-0000-0000-0000-0000000029b1',
   '00000000-0000-0000-0000-0000000029c1');

\echo 'the hash must be a lowercase SHA-256'
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d1', 'plain-token', now() + interval '1 day')$$, '23514');
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d1', repeat('A', 64), now() + interval '1 day')$$, '23514');
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d1', repeat('a', 63), now() + interval '1 day')$$, '23514');
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d1', repeat('g', 64), now() + interval '1 day')$$, '23514');

\echo 'the hash is not repeated'
insert into evidence_links (id, trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029f1', '00000000-0000-0000-0000-0000000029d1',
   pg_temp.hash(1), now() + interval '90 days');
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d2', pg_temp.hash(1), now() + interval '1 day')$$, '23505');

\echo 'the expiry is after the creation'
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d1', pg_temp.hash(2), now() - interval '1 day')$$, '23514');
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at) values
  ('00000000-0000-0000-0000-0000000029d1', pg_temp.hash(3), now() - interval '10 years')$$, '23514');

\echo 'the server dates the creation'
insert into evidence_links (id, trip_id, token_hash, expires_at, created_at) values
  ('00000000-0000-0000-0000-0000000029f2', '00000000-0000-0000-0000-0000000029d1',
   pg_temp.hash(4), '2999-01-01', '2000-01-01');
do $$
begin
  assert (select abs(extract(epoch from created_at - clock_timestamp())) < 60
    from evidence_links where id = '00000000-0000-0000-0000-0000000029f2'),
    'FAIL: link creation date comes from the client';
end $$;

\echo 'a link is born valid'
select pg_temp.refused($$insert into evidence_links (trip_id, token_hash, expires_at, revoked_at) values
  ('00000000-0000-0000-0000-0000000029d1', pg_temp.hash(5), '2999-01-01', now())$$, 'LT312');

\echo 'a link is only revoked, once, with the server date'
update evidence_links set revoked_at = '2000-01-01' where id = '00000000-0000-0000-0000-0000000029f1';
do $$
begin
  assert (select abs(extract(epoch from revoked_at - clock_timestamp())) < 60
    from evidence_links where id = '00000000-0000-0000-0000-0000000029f1'),
    'FAIL: revocation date comes from the client';
end $$;
select pg_temp.refused($$update evidence_links set revoked_at = null
  where id = '00000000-0000-0000-0000-0000000029f1'$$, 'LT312');
select pg_temp.refused($$update evidence_links set revoked_at = now() + interval '1 day'
  where id = '00000000-0000-0000-0000-0000000029f1'$$, 'LT312');

\echo 'nothing else about a link changes, even while revoking it'
select pg_temp.refused($$update evidence_links set expires_at = '2998-01-01'
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$update evidence_links set created_at = '2000-01-01'
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$update evidence_links set revoked_at = now(), expires_at = '2998-01-01'
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$update evidence_links set revoked_at = now(), token_hash = pg_temp.hash(9)
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$update evidence_links set revoked_at = now(),
  trip_id = '00000000-0000-0000-0000-0000000029d2'
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$update evidence_links set revoked_at = now(), created_at = '2000-01-01'
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$update evidence_links set revoked_at = now(),
  id = '00000000-0000-0000-0000-0000000029ff'
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
select pg_temp.refused($$delete from evidence_links
  where id = '00000000-0000-0000-0000-0000000029f2'$$, 'LT312');
do $$
begin
  assert (select revoked_at is null from evidence_links
    where id = '00000000-0000-0000-0000-0000000029f2'), 'FAIL: link changed by a refused update';
end $$;

\echo 'accesses cannot be changed or deleted'
insert into link_accesses (id, link_id) values
  ('00000000-0000-0000-0000-0000000029a1', '00000000-0000-0000-0000-0000000029f1');
select pg_temp.refused($$update link_accesses set accessed_at = now()
  where id = '00000000-0000-0000-0000-0000000029a1'$$, 'P0001');
select pg_temp.refused($$delete from link_accesses
  where id = '00000000-0000-0000-0000-0000000029a1'$$, 'P0001');

rollback;
\echo ALL EVIDENCE LINK CHECKS PASSED
