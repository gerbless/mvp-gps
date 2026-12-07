-- Server rules of the trip: how it is born, the departure evidence and the exceptions (MVP-29).
-- Every check raises on failure and the whole script runs in a transaction that is rolled back, so
-- it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

create function pg_temp.uid(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-' || lpad((300000 + n)::text, 12, '0'))::uuid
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
  -- The claims belong to this call: what runs next, as the owner, has no person.
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

-- Rows of departure evidence (or of another stage) for a trip.
create function pg_temp.add_evidence(t uuid, st evidence_stage, k evidence_kind, n int, tag text)
returns void language plpgsql as $$
begin
  for i in 1..n loop
    insert into evidence (trip_id, stage, kind, storage_path) values (t, st, k, tag || '/' || i);
  end loop;
end $$;

insert into auth.users (id) select pg_temp.uid(n) from generate_series(1, 9) n;
insert into clients (id, name, rut) values (pg_temp.uid(900), 'Rules org', '70000015-K');
insert into profiles (id, full_name, phone, role, client_id, active) values
  (pg_temp.uid(1), 'Ops', null, 'operaciones', null, true),
  (pg_temp.uid(2), 'Ops two', null, 'operaciones', null, true),
  (pg_temp.uid(3), 'Former ops', null, 'operaciones', null, false),
  (pg_temp.uid(4), 'Client', null, 'cliente', pg_temp.uid(900), true),
  (pg_temp.uid(5), 'Plain driver', '+56911119005', 'conductor', null, true);
insert into drivers (id) values (pg_temp.uid(5));
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values (pg_temp.uid(901), pg_temp.uid(900), pg_temp.uid(4), now(), 'rules');

-- A trip walked to the given state, with its own driver and vehicle. Departure evidence is complete.
create function pg_temp.trip_at(n int, target trip_status) returns uuid language plpgsql as $$
declare
  t uuid := pg_temp.uid(1000 + n);
  d uuid := pg_temp.uid(2000 + n);
begin
  insert into auth.users (id) values (d);
  insert into profiles (id, full_name, phone, role) values (d, 'Driver ' || n, '+5691112' || lpad(n::text, 4, '0'), 'conductor');
  insert into drivers (id) values (d);
  insert into vehicles (id, plate) values (d, 'RUL' || lpad(n::text, 3, '0'));
  insert into trips (id, request_id, client_id) values (t, pg_temp.uid(901), pg_temp.uid(900));
  update trips set status = 'asignado', driver_id = d, vehicle_id = d where id = t;
  update trips set status = 'aceptado' where id = t;
  update trips set status = 'en_origen' where id = t;
  if target in ('en_transito', 'en_destino') then
    perform pg_temp.add_evidence(t, 'salida', 'foto', 4, 'full' || n);
    perform pg_temp.add_evidence(t, 'salida', 'documento', 1, 'fulld' || n);
    perform pg_temp.add_evidence(t, 'salida', 'video', 1, 'fullv' || n);
    update trips set status = 'en_transito' where id = t;
  end if;
  if target = 'en_destino' then
    update trips set status = 'en_destino' where id = t;
  end if;
  return t;
end $$;

-- =====================================================================
\echo 'a trip created through the API is born pendiente'
-- =====================================================================
do $$
declare ins text := $s$insert into trips (request_id, client_id, status) values ('$s$ || pg_temp.uid(901) || $s$', '$s$ || pg_temp.uid(900) || $s$', '%s')$s$;
begin
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format(ins, 'en_transito')) = 'LT316',
    'FAIL: operations created a trip already en_transito';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format(ins, 'asignado')) = 'LT316',
    'FAIL: operations created a trip already asignado';
  assert pg_temp.run_as('service_role', null, format(ins, 'entregado')) = 'LT316',
    'FAIL: the server created a trip already entregado';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format(ins, 'pendiente')) = 'ok',
    'FAIL: operations could not create a pendiente trip';
  assert pg_temp.run_as('service_role', null, format(ins, 'pendiente')) = 'ok',
    'FAIL: the server could not create a pendiente trip';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), $q$insert into trips (request_id, client_id) values (
    '$q$ || pg_temp.uid(901) || $q$', '$q$ || pg_temp.uid(900) || $q$')$q$) = 'ok',
    'FAIL: a trip without a stated status was not pendiente';
end $$;

\echo 'direct SQL keeps creating trips in any state, for migrations and test data'
do $$
declare t uuid := pg_temp.trip_at(1, 'en_destino');
begin
  assert (select status from trips where id = t) = 'en_destino', 'FAIL: the owner could not build a trip step by step';
  insert into trips (request_id, client_id, driver_id, vehicle_id, status)
    values (pg_temp.uid(901), pg_temp.uid(900), pg_temp.uid(5), null, 'cancelado');
end $$;

-- =====================================================================
\echo 'a state is never skipped, and a retry changes nothing'
-- =====================================================================
do $$
declare t uuid := pg_temp.uid(1100);
begin
  insert into trips (id, request_id, client_id) values (t, pg_temp.uid(901), pg_temp.uid(900));
  assert pg_temp.run_as('postgres', null, format($q$update trips set status = 'en_transito' where id = '%s'$q$, t)) = 'P0001',
    'FAIL: pendiente skipped to en_transito';
  assert pg_temp.run_as('postgres', null, format($q$update trips set status = 'cerrado' where id = '%s'$q$, t)) <> 'ok',
    'FAIL: pendiente skipped to cerrado';
end $$;

do $$
declare
  t uuid := pg_temp.trip_at(2, 'en_origen');
  events int;
begin
  -- With the delivery evidence in place only the transition rules can refuse this jump.
  insert into evidence (trip_id, stage, kind, storage_path, signer_name) values (t, 'entrega', 'documento', 'skip2/doc', 'Signer');
  assert pg_temp.run_as('postgres', null, format($q$update trips set status = 'entregado' where id = '%s'$q$, t)) = 'P0001',
    'FAIL: en_origen skipped to entregado';
  assert pg_temp.run_as('postgres', null, format($q$update trips set status = 'aceptado' where id = '%s'$q$, t)) = 'P0001',
    'FAIL: a trip went back from en_origen to aceptado';
  select count(*) into events from trip_events where trip_id = t;
  update trips set status = 'en_origen' where id = t;
  assert (select count(*) from trip_events where trip_id = t) = events, 'FAIL: a retried transition wrote another event';
end $$;

-- =====================================================================
\echo 'a creation key identifies one attempt'
-- =====================================================================
do $$
declare t uuid := pg_temp.uid(1200);
begin
  insert into trips (id, request_id, client_id, creation_key) values (t, pg_temp.uid(901), pg_temp.uid(900), 'attempt-1');
  assert pg_temp.run_as('postgres', null, $q$insert into trips (request_id, client_id, creation_key)
    values ('$q$ || pg_temp.uid(901) || $q$', '$q$ || pg_temp.uid(900) || $q$', 'attempt-1')$q$) = '23505',
    'FAIL: a retried attempt created a second trip';
  assert pg_temp.run_as('postgres', null, $q$insert into trips (request_id, client_id, creation_key)
    values ('$q$ || pg_temp.uid(901) || $q$', '$q$ || pg_temp.uid(900) || $q$', 'attempt-2')$q$) = 'ok',
    'FAIL: a different attempt was refused';
  assert pg_temp.run_as('postgres', null, $q$insert into trips (request_id, client_id, creation_key)
    values ('$q$ || pg_temp.uid(901) || $q$', '$q$ || pg_temp.uid(900) || $q$', '   ')$q$) = '23514',
    'FAIL: a blank creation key was accepted';
  assert pg_temp.run_as('postgres', null, $q$insert into trips (request_id, client_id) values (
    '$q$ || pg_temp.uid(901) || $q$', '$q$ || pg_temp.uid(900) || $q$'), ('$q$ || pg_temp.uid(901) || $q$', '$q$ || pg_temp.uid(900) || $q$')$q$) = 'ok',
    'FAIL: trips without a key were limited';
  assert pg_temp.run_as('postgres', null, format($q$update trips set creation_key = 'other' where id = '%s'$q$, t)) = 'LT316',
    'FAIL: a creation key was changed';
  assert pg_temp.run_as('postgres', null, format($q$update trips set creation_key = null where id = '%s'$q$, t)) = 'LT316',
    'FAIL: a creation key was removed';
  assert pg_temp.run_as('postgres', null, format($q$update trips set creation_key = 'attempt-1' where id = '%s'$q$, t)) = 'ok',
    'FAIL: writing the same key again was refused';
end $$;
do $$
declare t uuid := pg_temp.uid(1201);
begin
  insert into trips (id, request_id, client_id) values (t, pg_temp.uid(901), pg_temp.uid(900));
  assert pg_temp.run_as('postgres', null, format($q$update trips set creation_key = 'late-key' where id = '%s'$q$, t)) = 'ok',
    'FAIL: a key could not be set on a trip that had none';
end $$;

-- =====================================================================
\echo 'the departure evidence is complete before the trip leaves'
-- =====================================================================
do $$
declare
  t uuid; up text;
begin
  -- no evidence
  t := pg_temp.trip_at(10, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: left without evidence';

  -- one photo
  perform pg_temp.add_evidence(t, 'salida', 'foto', 1, 'one10');
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: left with one photo';

  -- three photos, document and video
  perform pg_temp.add_evidence(t, 'salida', 'foto', 2, 'two10');
  perform pg_temp.add_evidence(t, 'salida', 'documento', 1, 'doc10');
  perform pg_temp.add_evidence(t, 'salida', 'video', 1, 'vid10');
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: left with three photos';

  -- the fourth photo completes it
  perform pg_temp.add_evidence(t, 'salida', 'foto', 1, 'four10');
  assert pg_temp.run_as('postgres', null, up) = 'ok', 'FAIL: complete evidence was refused';

  -- four photos and a video, no document
  t := pg_temp.trip_at(11, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  perform pg_temp.add_evidence(t, 'salida', 'foto', 4, 'p11');
  perform pg_temp.add_evidence(t, 'salida', 'video', 1, 'v11');
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: left without the dispatch document';

  -- four photos and a document, no video
  t := pg_temp.trip_at(12, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  perform pg_temp.add_evidence(t, 'salida', 'foto', 4, 'p12');
  perform pg_temp.add_evidence(t, 'salida', 'documento', 1, 'd12');
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: left without the video';

  -- complete evidence of the wrong stage
  t := pg_temp.trip_at(13, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  perform pg_temp.add_evidence(t, 'llegada', 'foto', 4, 'p13');
  perform pg_temp.add_evidence(t, 'llegada', 'documento', 1, 'd13');
  perform pg_temp.add_evidence(t, 'llegada', 'video', 1, 'v13');
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: arrival evidence counted as departure';

  -- complete evidence of another trip
  t := pg_temp.trip_at(14, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: the evidence of another trip counted';
end $$;

\echo 'the same rule holds for the server and for operations'
do $$
declare t uuid := pg_temp.trip_at(15, 'en_origen');
  up text := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
begin
  assert pg_temp.run_as('service_role', null, up) = 'P0001', 'FAIL: the server left without evidence';
  assert pg_temp.run_as('authenticated', pg_temp.uid(2015), format($q$select transition_trip('%s', 'en_transito')$q$, t)) = 'P0001', 'FAIL: the driver left without evidence';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), up) = '42501', 'FAIL: operations made the driver''s departure';
  assert pg_temp.run_as('service_role', null, format($q$select departure_evidence_complete('%s')$q$, t)) = 'ok',
    'FAIL: the server cannot ask whether the evidence is complete';
  assert not has_function_privilege('anon', 'public.departure_evidence_complete(uuid)', 'EXECUTE'),
    'FAIL: anonymous callers can execute departure_evidence_complete';
end $$;

-- =====================================================================
\echo 'an exception frees only the rule it names'
-- =====================================================================
do $$
declare t uuid; up text;
begin
  t := pg_temp.trip_at(20, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (t, 'delivery only', pg_temp.uid(1), 'entrega');
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: a delivery exception freed the departure';

  t := pg_temp.trip_at(21, 'en_origen');
  up := format($q$update trips set status = 'en_transito' where id = '%s'$q$, t);
  insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (t, 'no cameras', pg_temp.uid(1), 'salida');
  assert pg_temp.run_as('postgres', null, up) = 'ok', 'FAIL: a departure exception did not free the departure';

  -- that trip now arrives and cannot be delivered with only a departure exception
  update trips set status = 'en_destino' where id = t;
  up := format($q$update trips set status = 'entregado' where id = '%s'$q$, t);
  assert pg_temp.run_as('postgres', null, up) = 'P0001', 'FAIL: a departure exception freed the delivery';
  insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (t, 'unsigned note', pg_temp.uid(2), 'entrega');
  assert pg_temp.run_as('postgres', null, up) = 'ok', 'FAIL: a delivery exception did not free the delivery';
end $$;

\echo 'an exception names a known rule'
do $$
declare t uuid := pg_temp.trip_at(22, 'en_origen');
begin
  assert pg_temp.run_as('postgres', null, format($q$insert into trip_exceptions (trip_id, reason, authorized_by)
    values ('%s', 'x', '%s')$q$, t, pg_temp.uid(1))) = '23502', 'FAIL: an exception without a rule was accepted';
  assert pg_temp.run_as('postgres', null, format($q$insert into trip_exceptions (trip_id, reason, authorized_by, rule)
    values ('%s', 'x', '%s', 'cierre')$q$, t, pg_temp.uid(1))) = '23514', 'FAIL: an unknown rule was accepted';
end $$;

\echo 'an exception has a real reason and a valid author'
do $$
declare t uuid := pg_temp.trip_at(23, 'en_origen');
  base text := 'insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (''' || t || ''', %L, %L, ''salida'')';
begin
  assert pg_temp.run_as('postgres', null, format(base, '   ', pg_temp.uid(1))) = 'LT316', 'FAIL: a blank reason was accepted';
  assert pg_temp.run_as('postgres', null, format(base, '', pg_temp.uid(1))) = 'LT316', 'FAIL: an empty reason was accepted';
  assert pg_temp.run_as('postgres', null, format(base, 'ok', pg_temp.uid(5))) = 'LT316', 'FAIL: a driver authorized an exception';
  assert pg_temp.run_as('postgres', null, format(base, 'ok', pg_temp.uid(4))) = 'LT316', 'FAIL: a client authorized an exception';
  assert pg_temp.run_as('postgres', null, format(base, 'ok', pg_temp.uid(3))) = 'LT316', 'FAIL: a disabled operator authorized an exception';
  assert pg_temp.run_as('postgres', null, format(base, 'ok', pg_temp.uid(9))) = 'LT316', 'FAIL: an account without profile authorized an exception';
  -- the API does not write the table (MVP-41): operations signs through authorize_exception, in its own name
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format(base, 'ok', pg_temp.uid(1))) = '42501',
    'FAIL: operations wrote an exception directly';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format($q$select authorize_exception('%s', 'entrega', 'ok')::text$q$, t)) <> '42501',
    'FAIL: operations could not authorize through the function';
  assert (select authorized_by from trip_exceptions where trip_id = t and rule = 'entrega' and reason = 'ok') = pg_temp.uid(1),
    'FAIL: the exception was not signed in the name of operations';
  assert pg_temp.run_as('service_role', null, format(base, 'server decision', pg_temp.uid(2))) = 'ok',
    'FAIL: the server could not record an authorization by an operator';
  assert pg_temp.run_as('authenticated', pg_temp.uid(4), format(base, 'ok', pg_temp.uid(4))) <> 'ok',
    'FAIL: a client created an exception';
  assert pg_temp.run_as('authenticated', pg_temp.uid(5), format(base, 'ok', pg_temp.uid(5))) <> 'ok',
    'FAIL: a driver created an exception';
end $$;

\echo 'the server dates an exception'
do $$
declare t uuid := pg_temp.trip_at(24, 'en_origen'); d timestamptz;
begin
  insert into trip_exceptions (trip_id, reason, authorized_by, rule, created_at)
    values (t, 'back dated', pg_temp.uid(1), 'salida', '2020-01-01') returning created_at into d;
  assert d > now() - interval '1 minute', 'FAIL: an exception kept the date it was given';
end $$;

\echo 'an exception cannot be changed or erased'
do $$
declare t uuid := pg_temp.trip_at(25, 'en_origen'); e uuid;
begin
  insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (t, 'keep', pg_temp.uid(1), 'salida') returning id into e;
  assert pg_temp.run_as('postgres', null, format($q$update trip_exceptions set reason = 'changed' where id = '%s'$q$, e)) = 'P0001',
    'FAIL: an exception was changed';
  assert pg_temp.run_as('postgres', null, format($q$delete from trip_exceptions where id = '%s'$q$, e)) = 'P0001',
    'FAIL: an exception was deleted';
  assert pg_temp.run_as('authenticated', pg_temp.uid(1), format($q$delete from trip_exceptions where id = '%s'$q$, e)) in ('P0001', '42501'),
    'FAIL: operations deleted an exception';
end $$;

\echo 'who learns whether an exception exists'
do $$
declare t uuid := pg_temp.trip_at(26, 'en_origen');
  q text := format($q$select (trip_has_exception('%s', 'salida'))::int$q$, t);
begin
  insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (t, 'asked', pg_temp.uid(1), 'salida');
  assert pg_temp.run_as('anon', null, q) = '42501', 'FAIL: anonymous callers ask about exceptions';
  assert trip_has_exception(t, 'salida'), 'FAIL: direct SQL does not see the exception';
  assert not trip_has_exception(t, 'entrega'), 'FAIL: the exception was seen for another rule';
  assert to_regprocedure('trip_has_exception(uuid)') is null, 'FAIL: the old one-argument function still exists';
  assert not has_function_privilege('anon', 'public.trip_has_exception(uuid, text)', 'EXECUTE'), 'FAIL: anon can execute trip_has_exception';
  assert has_function_privilege('authenticated', 'public.trip_has_exception(uuid, text)', 'EXECUTE'), 'FAIL: signed-in people cannot execute it';
  assert has_function_privilege('service_role', 'public.trip_has_exception(uuid, text)', 'EXECUTE'), 'FAIL: the server cannot execute it';
end $$;

\echo 'the new trigger functions are not callable from the API'
do $$
declare f text;
begin
  foreach f in array array['guard_trip_creation', 'guard_trip_exception'] loop
    assert not has_function_privilege('anon', format('public.%I()', f), 'EXECUTE')
       and not has_function_privilege('authenticated', format('public.%I()', f), 'EXECUTE')
       and not has_function_privilege('service_role', format('public.%I()', f), 'EXECUTE'),
      'FAIL: ' || f || ' is callable from the API';
  end loop;
end $$;

\echo 'ALL TRIP RULE CHECKS PASSED'
rollback;
