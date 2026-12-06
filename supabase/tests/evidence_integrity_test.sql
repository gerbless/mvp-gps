-- Evidence integrity (MVP-26). Every check raises on failure and the whole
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

insert into auth.users (id) values ('00000000-0000-0000-0000-000000002901');
insert into profiles (id, full_name, phone, role)
  values ('00000000-0000-0000-0000-000000002901', 'Ops', null, 'operaciones');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000029c1', 'Evidence Org', '70000002-8');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('00000000-0000-0000-0000-0000000029b1', '00000000-0000-0000-0000-0000000029c1',
          '00000000-0000-0000-0000-000000002901', now(), 'Carga');
insert into trips (id, request_id, client_id) values
  ('00000000-0000-0000-0000-0000000029d1', '00000000-0000-0000-0000-0000000029b1',
   '00000000-0000-0000-0000-0000000029c1'),
  ('00000000-0000-0000-0000-0000000029d2', '00000000-0000-0000-0000-0000000029b1',
   '00000000-0000-0000-0000-0000000029c1');

\echo 'the server dates every evidence'
insert into evidence (id, trip_id, stage, kind, storage_path, created_at) values
  ('00000000-0000-0000-0000-0000000029e1', '00000000-0000-0000-0000-0000000029d1',
   'salida', 'foto', 'one/salida.jpg', '2000-01-01'),
  ('00000000-0000-0000-0000-0000000029e2', '00000000-0000-0000-0000-0000000029d1',
   'salida', 'foto', 'one/future.jpg', '2999-01-01');
do $$
begin
  assert (select count(*) from evidence
    where id in ('00000000-0000-0000-0000-0000000029e1', '00000000-0000-0000-0000-0000000029e2')
      and abs(extract(epoch from created_at - clock_timestamp())) < 60) = 2,
    'FAIL: evidence dates come from the client';
end $$;

\echo 'the path has text and is unique'
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000029d1', 'salida', 'foto', '')$$, '23514');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000029d1', 'salida', 'foto', '   ')$$, '23514');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000029d1', 'salida', 'foto', 'one/salida.jpg')$$, '23505');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000029d2', 'llegada', 'foto', 'one/salida.jpg')$$, '23505');

\echo 'the signer only belongs to the delivery document'
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000029d1', 'entrega', 'foto', 'two/foto.jpg', 'Recibe')$$, '23514');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000029d1', 'salida', 'documento', 'two/doc.jpg', 'Recibe')$$, '23514');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000029d1', 'entrega', 'video', 'two/video.mp4', 'Recibe')$$, '23514');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000029d1', 'entrega', 'documento', 'two/blank.jpg', '  ')$$, '23514');
select pg_temp.refused($$insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000029d1', 'entrega', 'documento', 'two/empty.jpg', '')$$, '23514');

\echo 'a signed delivery document is accepted'
insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000029d1', 'entrega', 'documento', 'two/ok.jpg', 'Recibe');
do $$
begin
  assert exists (select 1 from evidence where storage_path = 'two/ok.jpg' and signer_name = 'Recibe'),
    'FAIL: signed document not stored';
end $$;

\echo 'evidence cannot be changed or deleted'
select pg_temp.refused($$update evidence set storage_path = 'x/y.jpg' where storage_path = 'one/salida.jpg'$$, 'P0001');
select pg_temp.refused($$delete from evidence where storage_path = 'one/salida.jpg'$$, 'P0001');

rollback;
\echo ALL EVIDENCE INTEGRITY CHECKS PASSED
