-- Notification delivery (MVP-26). Every check raises on failure and the whole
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
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000029c1', 'Notify Org', '70000008-7');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('00000000-0000-0000-0000-0000000029b1', '00000000-0000-0000-0000-0000000029c1',
          '00000000-0000-0000-0000-000000002901', now(), 'Carga');
insert into trips (id, request_id, client_id) values
  ('00000000-0000-0000-0000-0000000029d1', '00000000-0000-0000-0000-0000000029b1',
   '00000000-0000-0000-0000-0000000029c1'),
  ('00000000-0000-0000-0000-0000000029d2', '00000000-0000-0000-0000-0000000029b1',
   '00000000-0000-0000-0000-0000000029c1');

-- Notification ids end in a two digit suffix.
create function pg_temp.notify(suffix text, event notify_event default 'salida',
                               with_trip boolean default true)
returns void language sql as $$
  insert into notifications (id, trip_id, channel, event, recipient, dedupe_key) values (
    ('00000000-0000-0000-0000-0000000030' || suffix)::uuid,
    case when with_trip then '00000000-0000-0000-0000-0000000029d1'::uuid end,
    'email', event, 'ops@example.com', 'key-' || suffix)
$$;
create function pg_temp.attempt(suffix text, state notify_status, failure text default null)
returns void language sql as $$
  insert into notification_attempts (notification_id, status, error)
  values (('00000000-0000-0000-0000-0000000030' || suffix)::uuid, state, failure)
$$;
create function pg_temp.state(suffix text) returns notify_status language sql as $$
  select status from notifications where id = ('00000000-0000-0000-0000-0000000030' || suffix)::uuid
$$;

\echo 'a notification is born pending and complete'
select pg_temp.notify('01');
do $$ begin assert pg_temp.state('01') = 'pendiente', 'FAIL: not pending'; end $$;
select pg_temp.refused($$insert into notifications (trip_id, channel, event, recipient, dedupe_key, status) values
  ('00000000-0000-0000-0000-0000000029d1', 'email', 'salida', 'a@b.cl', 'k-sent', 'enviado')$$, 'LT313');
select pg_temp.refused($$insert into notifications (trip_id, channel, event, recipient, dedupe_key) values
  ('00000000-0000-0000-0000-0000000029d1', 'email', 'salida', '  ', 'k-blank-recipient')$$, '23514');
select pg_temp.refused($$insert into notifications (trip_id, channel, event, recipient, dedupe_key) values
  ('00000000-0000-0000-0000-0000000029d1', 'email', 'salida', 'a@b.cl', '')$$, '23514');
select pg_temp.refused($$insert into notifications (trip_id, channel, event, recipient, dedupe_key) values
  ('00000000-0000-0000-0000-0000000029d1', 'email', 'salida', 'a@b.cl', 'key-01')$$, '23505');
select pg_temp.refused($$insert into notifications (trip_id, channel, event, recipient, dedupe_key) values
  ('00000000-0000-0000-0000-0000000029d1', 'email', 'salida', 'a@b.cl', null)$$, '23502');
select pg_temp.refused($$insert into notifications (trip_id, channel, event, recipient, dedupe_key) values
  ('00000000-0000-0000-0000-0000000029d1', 'email', 'salida', null, 'k-null-recipient')$$, '23502');
select pg_temp.refused($$select pg_temp.notify('02', 'llegada', false)$$, '23514');
select pg_temp.refused($$select pg_temp.notify('03', 'entrega', false)$$, '23514');
select pg_temp.refused($$select pg_temp.notify('04', 'salida', false)$$, '23514');
select pg_temp.notify('05', 'bodega_alerta', false);

\echo 'the status follows the attempts'
select pg_temp.attempt('01', 'fallido', 'timeout');
do $$ begin assert pg_temp.state('01') = 'fallido', 'FAIL: failed attempt not reflected'; end $$;
select pg_temp.attempt('01', 'enviado');
do $$
begin
  assert pg_temp.state('01') = 'enviado', 'FAIL: retry not reflected';
  assert (select count(*) from notification_attempts
    where notification_id = '00000000-0000-0000-0000-000000003001') = 2, 'FAIL: attempts lost';
end $$;

\echo 'a sent notification takes no more attempts'
select pg_temp.refused($$select pg_temp.attempt('01', 'enviado')$$, 'LT313');
select pg_temp.refused($$select pg_temp.attempt('01', 'fallido', 'late')$$, 'LT313');
do $$ begin assert pg_temp.state('01') = 'enviado', 'FAIL: sent notification changed'; end $$;

\echo 'one statement cannot record two sends either'
select pg_temp.notify('10');
select pg_temp.refused($$insert into notification_attempts (notification_id, status)
  select '00000000-0000-0000-0000-000000003010', 'enviado' from generate_series(1, 2)$$, 'LT313');
select pg_temp.refused($$insert into notification_attempts (notification_id, status, error) values
  ('00000000-0000-0000-0000-000000003010', 'enviado', null),
  ('00000000-0000-0000-0000-000000003010', 'fallido', 'after the send')$$, 'LT313');
do $$
begin
  assert pg_temp.state('10') = 'pendiente', 'FAIL: refused statement changed the notification';
  assert (select count(*) from notification_attempts
    where notification_id = '00000000-0000-0000-0000-000000003010') = 0, 'FAIL: refused attempts were kept';
end $$;
insert into notification_attempts (notification_id, status, error) values
  ('00000000-0000-0000-0000-000000003010', 'fallido', 'first try'),
  ('00000000-0000-0000-0000-000000003010', 'enviado', null);
do $$ begin assert pg_temp.state('10') = 'enviado', 'FAIL: failure then send in one statement'; end $$;

\echo 'a notification already sent before the rules existed takes no attempts'
alter table notifications disable trigger notifications_guard;
insert into notifications (id, trip_id, channel, event, recipient, dedupe_key, status) values
  ('00000000-0000-0000-0000-000000003011', '00000000-0000-0000-0000-0000000029d1',
   'email', 'salida', 'ops@example.com', 'key-11', 'enviado');
alter table notifications enable trigger notifications_guard;
select pg_temp.refused($$select pg_temp.attempt('11', 'enviado')$$, 'LT313');

\echo 'attempts are valid and dated by the server'
select pg_temp.refused($$select pg_temp.attempt('05', 'pendiente')$$, '23514');
select pg_temp.refused($$select pg_temp.attempt('05', 'fallido')$$, '23514');
select pg_temp.refused($$select pg_temp.attempt('05', 'fallido', '   ')$$, '23514');
insert into notification_attempts (id, notification_id, status, attempted_at) values
  ('00000000-0000-0000-0000-0000000030b9', '00000000-0000-0000-0000-000000003005', 'enviado', '2000-01-01');
do $$
begin
  assert (select abs(extract(epoch from attempted_at - clock_timestamp())) < 60
    from notification_attempts where id = '00000000-0000-0000-0000-0000000030b9'),
    'FAIL: attempt date comes from the client';
  assert pg_temp.state('05') = 'enviado', 'FAIL: bodega alert not sent';
end $$;

\echo 'nobody changes the status by hand'
select pg_temp.notify('06');
select pg_temp.refused($$update notifications set status = 'enviado'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$update notifications set status = 'pendiente'
  where id = '00000000-0000-0000-0000-000000003001'$$, 'LT313');

\echo 'a notification keeps its identity and is never deleted'
select pg_temp.refused($$update notifications set recipient = 'x@y.cl'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$update notifications set channel = 'whatsapp'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$update notifications set event = 'llegada'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$update notifications set trip_id = '00000000-0000-0000-0000-0000000029d2'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$update notifications set dedupe_key = 'other'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$update notifications set created_at = '2000-01-01'
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');
select pg_temp.refused($$delete from notifications
  where id = '00000000-0000-0000-0000-000000003006'$$, 'LT313');

\echo 'even the attempt trigger path changes only the status'
-- A probe trigger runs after the status sync, so its update happens inside a trigger too.
create function pg_temp.probe() returns trigger language plpgsql as $$
begin
  execute format('update notifications set %s where id = $1', current_setting('lt.change'))
    using new.notification_id;
  return new;
end $$;
create trigger zz_probe after insert on notification_attempts
  for each row execute function pg_temp.probe();
select pg_temp.notify('07');
select pg_temp.notify('08');
select set_config('lt.change', 'status = status', true);
select pg_temp.attempt('08', 'fallido', 'probe works');
do $$
declare change text;
begin
  foreach change in array array[
    'recipient = ''x@y.cl''', 'channel = ''whatsapp''', 'event = ''llegada''',
    'trip_id = ''00000000-0000-0000-0000-0000000029d2''', 'dedupe_key = ''other''',
    'created_at = ''2000-01-01''', 'id = ''00000000-0000-0000-0000-000000003099'''
  ] loop
    perform set_config('lt.change', change, true);
    perform pg_temp.refused($q$select pg_temp.attempt('07', 'fallido', 'probe')$q$, 'LT313');
  end loop;
  assert pg_temp.state('07') = 'pendiente', 'FAIL: refused attempt changed the notification';
end $$;
drop trigger zz_probe on notification_attempts;

\echo 'the server dates the creation'
insert into notifications (id, trip_id, channel, event, recipient, dedupe_key, created_at) values
  ('00000000-0000-0000-0000-000000003009', '00000000-0000-0000-0000-0000000029d1',
   'email', 'salida', 'ops@example.com', 'key-09', '2000-01-01');
do $$
begin
  assert (select abs(extract(epoch from created_at - clock_timestamp())) < 60
    from notifications where id = '00000000-0000-0000-0000-000000003009'),
    'FAIL: notification date comes from the client';
end $$;

\echo 'attempts cannot be changed or deleted'
select pg_temp.refused($$update notification_attempts set error = 'x'
  where id = '00000000-0000-0000-0000-0000000030b9'$$, 'P0001');
select pg_temp.refused($$delete from notification_attempts
  where id = '00000000-0000-0000-0000-0000000030b9'$$, 'P0001');

rollback;
\echo ALL NOTIFICATION DELIVERY CHECKS PASSED
