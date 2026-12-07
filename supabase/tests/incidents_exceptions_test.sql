-- Incidents and authorized exceptions of a trip (MVP-41). Every check raises on failure and the whole
-- script runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Runs a statement as a signed-in person (or anonymous when sub is null) and answers its text result,
-- or ERR:<sqlstate> when it fails. The claims are cleared after each call: the next statement, as the
-- owner, has no person.
create function pg_temp.try(who text, sub text, stmt text) returns text language plpgsql as $$
declare result text;
begin
  perform set_config('request.jwt.claims',
    case when sub is null then json_build_object('role', who)::text
         else json_build_object('sub', sub, 'role', who)::text end, true);
  execute 'set local role ' || who;
  begin
    execute stmt into result;
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return 'ERR:' || sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return result;
end $$;

-- Runs a statement as the owner of the database and answers its SQLSTATE, or ok.
create function pg_temp.run_owner(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

create function pg_temp.id(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000' || lpad(n::text, 4, '0'))::uuid
$$;
create function pg_temp.sub(n int) returns text language sql immutable as $$ select pg_temp.id(n)::text $$;

-- incident(who, sub, trip, type, description, key)
create function pg_temp.incident(who text, sub text, trip uuid, kind text, descr text, key uuid default null)
returns text language sql as $$
  select pg_temp.try(who, sub, format('select register_incident(%L, %L, %L, %L)::text', trip, kind, descr, key))
$$;
-- exception(who, sub, trip, rule, reason)
create function pg_temp.exc(who text, sub text, trip uuid, rule_name text, why text)
returns text language sql as $$
  select pg_temp.try(who, sub, format('select authorize_exception(%L, %L, %L)::text', trip, rule_name, why))
$$;

-- People: 4601 operations; 4602 client; 4611 driver of trip A; 4612 another driver.
insert into auth.users (id) select pg_temp.id(n) from unnest(array[4601, 4602, 4611, 4612]) as n;
insert into clients (id, name, rut) values (pg_temp.id(4691), 'Incident Org', '70000041-9');
insert into profiles (id, full_name, phone, role, client_id) values
  (pg_temp.id(4601), 'Ops Person', null, 'operaciones', null),
  (pg_temp.id(4602), 'Client', null, 'cliente', pg_temp.id(4691)),
  (pg_temp.id(4611), 'Driver A', '+56946000011', 'conductor', null),
  (pg_temp.id(4612), 'Driver B', '+56946000012', 'conductor', null);
insert into drivers (id) values (pg_temp.id(4611)), (pg_temp.id(4612));
insert into vehicles (id, plate) values (pg_temp.id(4681), 'T46001');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values (pg_temp.id(4671), pg_temp.id(4691), pg_temp.id(4601), now(), 'Carga');
-- Trip A: accepted by driver A. Trip P: pending, without driver. Trip X: cancelled.
insert into trips (id, request_id, client_id) values
  (pg_temp.id(4661), pg_temp.id(4671), pg_temp.id(4691)),
  (pg_temp.id(4662), pg_temp.id(4671), pg_temp.id(4691)),
  (pg_temp.id(4663), pg_temp.id(4671), pg_temp.id(4691));
do $$
begin
  perform pg_temp.try('authenticated', pg_temp.sub(4601),
    format('select assign_trip(%L, %L, %L)::text', pg_temp.id(4661), pg_temp.id(4611), pg_temp.id(4681)));
  perform pg_temp.try('authenticated', pg_temp.sub(4611),
    format('select transition_trip(%L, ''aceptado'', null)::text', pg_temp.id(4661)));
  assert pg_temp.try('authenticated', pg_temp.sub(4601),
    format('select transition_trip(%L, ''cancelado'', ''Cliente desistio'')::text', pg_temp.id(4663))) = 'cancelado',
    'FAIL: the fixture trip was not cancelled';
end $$;

\echo 'the functions are for signed-in people only and cannot be tricked by a search path'
do $$
begin
  assert not has_function_privilege('anon', 'register_incident(uuid, text, text, uuid)', 'execute'), 'FAIL: anon runs register_incident';
  assert has_function_privilege('authenticated', 'register_incident(uuid, text, text, uuid)', 'execute'), 'FAIL: authenticated cannot run register_incident';
  assert not has_function_privilege('anon', 'authorize_exception(uuid, text, text)', 'execute'), 'FAIL: anon runs authorize_exception';
  assert has_function_privilege('authenticated', 'authorize_exception(uuid, text, text)', 'execute'), 'FAIL: authenticated cannot run authorize_exception';
  assert (select bool_and(p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
          from pg_proc p where p.proname in ('register_incident', 'authorize_exception')), 'FAIL: the functions are not security definer with a fixed search path';
end $$;

\echo 'operations registers an incident of a trip in course, with the author and the hour of the server'
do $$
declare got text; row_ incidents;
begin
  got := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Golpe en el costado');
  assert got !~ '^ERR', 'FAIL: operations could not register: ' || got;
  select * into row_ from incidents where id = got::uuid;
  assert row_.trip_id = pg_temp.id(4661) and row_.type = 'daño' and row_.description = 'Golpe en el costado', 'FAIL: the incident was stored wrong';
  assert row_.created_by = pg_temp.id(4601), 'FAIL: the author is not the person who registered';
  assert abs(extract(epoch from (clock_timestamp() - row_.created_at))) < 60, 'FAIL: the hour is not the one of the server';
end $$;

\echo 'the driver of the trip registers an incident in his name'
do $$
declare got text;
begin
  got := pg_temp.incident('authenticated', pg_temp.sub(4611), pg_temp.id(4661), 'retraso', 'Taco en la ruta');
  assert got !~ '^ERR', 'FAIL: the driver could not register: ' || got;
  assert (select created_by from incidents where id = got::uuid) = pg_temp.id(4611), 'FAIL: the incident is not in the name of the driver';
end $$;

\echo 'a driver who does not have the trip finds no trip'
do $$
begin
  assert pg_temp.incident('authenticated', pg_temp.sub(4612), pg_temp.id(4661), 'daño', 'Ajeno') = 'ERR:LT801', 'FAIL: another driver registered on trip A';
  assert pg_temp.incident('authenticated', pg_temp.sub(4611), pg_temp.id(4662), 'daño', 'Sin conductor') = 'ERR:LT801', 'FAIL: a driver registered on a trip that is not his';
end $$;

\echo 'a client, a request without a session and anyone else is refused'
do $$
begin
  assert pg_temp.incident('authenticated', pg_temp.sub(4602), pg_temp.id(4661), 'daño', 'Cliente') = 'ERR:42501', 'FAIL: a client registered';
  assert pg_temp.incident('anon', null, pg_temp.id(4661), 'daño', 'Anonimo') = 'ERR:42501', 'FAIL: anonymous registered';
  assert pg_temp.incident('authenticated', null, pg_temp.id(4661), 'daño', 'Sin sesion') = 'ERR:42501', 'FAIL: a request without a person registered';
end $$;

\echo 'an incident needs a type and a description'
do $$
begin
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', '') = 'ERR:LT803', 'FAIL: empty description';
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', E'  \n ') = 'ERR:LT803', 'FAIL: blank description';
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', null) = 'ERR:LT803', 'FAIL: null description';
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), ' ', 'Algo') = 'ERR:LT803', 'FAIL: blank type';
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), null, 'Algo') = 'ERR:LT803', 'FAIL: null type';
end $$;

\echo 'a trip that does not exist or is closed takes no incident'
do $$
begin
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4699), 'daño', 'Fantasma') = 'ERR:LT801', 'FAIL: missing trip';
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4663), 'daño', 'Cancelado') = 'ERR:LT802', 'FAIL: cancelled trip';
end $$;

\echo 'the same key answers the incident already registered'
do $$
declare k uuid := pg_temp.id(4777); first_ text; again text; other text; before_count int;
begin
  first_ := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Rayón', k);
  again := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Rayón', k);
  assert first_ = again, 'FAIL: the retry registered another incident';
  assert (select count(*) from incidents where trip_id = pg_temp.id(4661) and client_key = k) = 1, 'FAIL: the key repeated';
  other := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Rayón', pg_temp.id(4778));
  assert other <> first_, 'FAIL: another key answered the same incident';
  select count(*) into before_count from incidents where trip_id = pg_temp.id(4661);
  perform pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Sin clave');
  perform pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Sin clave');
  assert (select count(*) from incidents where trip_id = pg_temp.id(4661)) = before_count + 2, 'FAIL: without a key every call is its own incident';
end $$;

\echo 'the key of another trip is another incident'
do $$
declare k uuid := pg_temp.id(4779); a text; b text;
begin
  a := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'daño', 'Uno', k);
  b := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4662), 'daño', 'Otro', k);
  assert a !~ '^ERR' and b !~ '^ERR' and a <> b, 'FAIL: a key reused in another trip answered the first one';
end $$;

\echo 'operations authorizes an exception of a rule, in its name'
do $$
declare got text; row_ trip_exceptions;
begin
  got := pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'entrega', 'Cliente sin firma disponible');
  assert got !~ '^ERR', 'FAIL: operations could not authorize: ' || got;
  select * into row_ from trip_exceptions where id = got::uuid;
  assert row_.rule = 'entrega' and row_.reason = 'Cliente sin firma disponible' and row_.authorized_by = pg_temp.id(4601), 'FAIL: the exception was stored wrong';
  assert abs(extract(epoch from (clock_timestamp() - row_.created_at))) < 60, 'FAIL: the hour is not the one of the server';
  assert trip_exception_on_file(pg_temp.id(4661), 'entrega'), 'FAIL: the delivery exception is not on file';
  assert not trip_exception_on_file(pg_temp.id(4661), 'salida'), 'FAIL: the delivery exception freed the departure';
end $$;

\echo 'only operations authorizes, with a known rule and a reason'
do $$
begin
  assert pg_temp.exc('authenticated', pg_temp.sub(4611), pg_temp.id(4661), 'salida', 'Conductor') = 'ERR:42501', 'FAIL: a driver authorized';
  assert pg_temp.exc('authenticated', pg_temp.sub(4602), pg_temp.id(4661), 'salida', 'Cliente') = 'ERR:42501', 'FAIL: a client authorized';
  assert pg_temp.exc('anon', null, pg_temp.id(4661), 'salida', 'Anonimo') = 'ERR:42501', 'FAIL: anonymous authorized';
  assert pg_temp.exc('authenticated', null, pg_temp.id(4661), 'salida', 'Sin sesion') = 'ERR:42501', 'FAIL: a request without a person authorized';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'ruta', 'Otra regla') = 'ERR:LT804', 'FAIL: an unknown rule';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), null, 'Sin regla') = 'ERR:LT804', 'FAIL: a null rule';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'salida', '') = 'ERR:LT316', 'FAIL: empty reason';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'salida', '  ') = 'ERR:LT316', 'FAIL: blank reason';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'salida', null) = 'ERR:LT316', 'FAIL: null reason';
  assert not exists (select 1 from trip_exceptions where trip_id = pg_temp.id(4661) and rule = 'salida'), 'FAIL: a refused exception left a row';
end $$;

\echo 'a trip that does not exist or is closed takes no exception'
do $$
begin
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4699), 'salida', 'Fantasma') = 'ERR:LT801', 'FAIL: missing trip';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4663), 'salida', 'Cancelado') = 'ERR:LT802', 'FAIL: cancelled trip';
end $$;

\echo 'the same rule of the same trip is authorized once and the first reason stays'
do $$
declare first_ text; again text;
begin
  first_ := pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'salida', 'Cámaras sin batería');
  again := pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4661), 'salida', 'Otro motivo');
  assert first_ !~ '^ERR' and first_ = again, 'FAIL: the retry authorized another exception';
  assert (select count(*) from trip_exceptions where trip_id = pg_temp.id(4661) and rule = 'salida') = 1, 'FAIL: the rule repeated';
  assert (select reason from trip_exceptions where id = first_::uuid) = 'Cámaras sin batería', 'FAIL: the reason changed';
end $$;

\echo 'nobody writes the tables from the API outside the functions'
do $$
declare stmt text;
begin
  foreach stmt in array array[
    format('insert into incidents (trip_id, type, description) values (%L, ''x'', ''y'') returning ''x''', pg_temp.id(4661)),
    'update incidents set description = ''cambiada'' returning ''x''',
    'delete from incidents returning ''x''',
    format('insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (%L, ''y'', %L, ''salida'') returning ''x''', pg_temp.id(4662), pg_temp.id(4601)),
    'update trip_exceptions set reason = ''cambiada'' returning ''x''',
    'delete from trip_exceptions returning ''x'''
  ] loop
    assert pg_temp.try('authenticated', pg_temp.sub(4601), stmt) = 'ERR:42501', 'FAIL: operations wrote directly: ' || stmt;
    assert pg_temp.try('authenticated', pg_temp.sub(4611), stmt) = 'ERR:42501', 'FAIL: a driver wrote directly: ' || stmt;
    assert pg_temp.try('anon', null, stmt) = 'ERR:42501', 'FAIL: anonymous wrote directly: ' || stmt;
  end loop;
end $$;

\echo 'not even the owner changes or deletes them, nor stores an incident without a description'
do $$
begin
  begin
    update incidents set description = 'otra';
    raise exception 'FAIL: an incident was updated';
  exception when others then
    assert sqlstate = 'P0001' and sqlerrm like '%append-only%', 'FAIL: unexpected ' || sqlstate || ' ' || sqlerrm;
  end;
  begin
    delete from incidents;
    raise exception 'FAIL: an incident was deleted';
  exception when others then
    assert sqlstate = 'P0001' and sqlerrm like '%append-only%', 'FAIL: unexpected ' || sqlstate || ' ' || sqlerrm;
  end;
  begin
    insert into incidents (trip_id, type, description) values (pg_temp.id(4661), 'daño', '  ');
    raise exception 'FAIL: an incident without a description was stored';
  exception when others then
    assert sqlstate = 'LT803', 'FAIL: unexpected ' || sqlstate || ' ' || sqlerrm;
  end;
  begin
    insert into incidents (trip_id, type, description) values (pg_temp.id(4663), 'daño', 'En un viaje cancelado');
    raise exception 'FAIL: an incident was stored in a closed trip';
  exception when others then
    assert sqlstate = 'LT802', 'FAIL: unexpected ' || sqlstate || ' ' || sqlerrm;
  end;
  begin
    insert into trip_exceptions (trip_id, reason, authorized_by, rule) values (pg_temp.id(4661), 'duplicada', pg_temp.id(4601), 'entrega');
    raise exception 'FAIL: a second exception of the same rule was stored';
  exception when unique_violation then
    null;
  end;
end $$;

\echo 'who reads what: operations all, the driver his trips, nobody else'
do $$
begin
  assert pg_temp.try('authenticated', pg_temp.sub(4601), 'select count(*)::text from incidents') = (select count(*)::text from incidents), 'FAIL: operations does not read every incident';
  assert pg_temp.try('authenticated', pg_temp.sub(4611), 'select count(*)::text from incidents') = (select count(*)::text from incidents where trip_id = pg_temp.id(4661)), 'FAIL: the driver does not read exactly his incidents';
  assert pg_temp.try('authenticated', pg_temp.sub(4612), 'select count(*)::text from incidents') = '0', 'FAIL: another driver reads incidents';
  assert pg_temp.try('authenticated', pg_temp.sub(4602), 'select count(*)::text from incidents') = '0', 'FAIL: a client reads incidents';
  assert pg_temp.try('authenticated', pg_temp.sub(4601), 'select count(*)::text from trip_exceptions') = (select count(*)::text from trip_exceptions), 'FAIL: operations does not read every exception';
  assert pg_temp.try('authenticated', pg_temp.sub(4611), 'select count(*)::text from trip_exceptions') = '0', 'FAIL: a driver reads exceptions';
  assert pg_temp.try('authenticated', pg_temp.sub(4602), 'select count(*)::text from trip_exceptions') = '0', 'FAIL: a client reads exceptions';
end $$;

\echo 'operations reads the name of the author of an incident and of an exception'
do $$
begin
  assert pg_temp.try('authenticated', pg_temp.sub(4601), format(
    $q$select string_agg(distinct p.full_name, ',') from incidents i join profiles p on p.id = i.created_by where i.trip_id = %L$q$, pg_temp.id(4661))) = 'Driver A,Ops Person',
    'FAIL: operations does not read the authors of the incidents';
  assert pg_temp.try('authenticated', pg_temp.sub(4601), format(
    $q$select string_agg(distinct p.full_name, ',') from trip_exceptions e join profiles p on p.id = e.authorized_by where e.trip_id = %L$q$, pg_temp.id(4661))) = 'Ops Person',
    'FAIL: operations does not read the authors of the exceptions';
end $$;

\echo 'the server dates an incident and signs it with the person of the session'
do $$
declare dated timestamptz; signer uuid;
begin
  -- Even the owner of the database cannot back date an incident.
  insert into incidents (trip_id, type, description, created_at)
    values (pg_temp.id(4661), 'daño', 'back dated', '2020-01-01') returning created_at into dated;
  assert dated > now() - interval '1 minute', 'FAIL: an incident kept the date it was given';

  -- With a session, the author is that person whatever the row says.
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.sub(4601), 'role', 'authenticated')::text, true);
  insert into incidents (trip_id, type, description, created_by)
    values (pg_temp.id(4661), 'daño', 'signed by another', pg_temp.id(4611)) returning created_by into signer;
  perform set_config('request.jwt.claims', '', true);
  assert signer = pg_temp.id(4601), 'FAIL: an incident was signed in the name of another person';
end $$;

\echo 'a closed or rejected trip takes nothing either, and the table itself asks for a type'
do $$
declare closed uuid := pg_temp.id(4664); rejected uuid := pg_temp.id(4665);
begin
  -- The state machine does not let a trip be born closed: the fixture skips it, inside this rollback.
  insert into trips (id, request_id, client_id) values
    (closed, pg_temp.id(4671), pg_temp.id(4691)),
    (rejected, pg_temp.id(4671), pg_temp.id(4691));
  alter table trips disable trigger user;
  update trips set status = 'cerrado', driver_id = pg_temp.id(4611), vehicle_id = pg_temp.id(4681) where id = closed;
  update trips set status = 'rechazado', driver_id = pg_temp.id(4611), vehicle_id = pg_temp.id(4681) where id = rejected;
  alter table trips enable trigger user;
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), closed, 'daño', 'Cerrado') = 'ERR:LT802', 'FAIL: closed trip took an incident';
  assert pg_temp.incident('authenticated', pg_temp.sub(4601), rejected, 'daño', 'Rechazado') = 'ERR:LT802', 'FAIL: rejected trip took an incident';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), closed, 'salida', 'Cerrado') = 'ERR:LT802', 'FAIL: closed trip took an exception';
  assert pg_temp.exc('authenticated', pg_temp.sub(4601), rejected, 'salida', 'Rechazado') = 'ERR:LT802', 'FAIL: rejected trip took an exception';
  assert pg_temp.run_owner(format($q$insert into incidents (trip_id, type, description) values (%L, 'daño', 'x')$q$, closed)) = 'LT802', 'FAIL: the table took an incident of a closed trip';
  assert pg_temp.run_owner(format($q$insert into incidents (trip_id, type, description) values (%L, 'daño', 'x')$q$, rejected)) = 'LT802', 'FAIL: the table took an incident of a rejected trip';
  assert pg_temp.run_owner(format($q$insert into incidents (trip_id, type, description) values (%L, '  ', 'x')$q$, pg_temp.id(4661))) = 'LT803', 'FAIL: the table took an incident without a type';
end $$;

\echo 'what is written is trimmed'
do $$
declare i text; e text;
begin
  i := pg_temp.incident('authenticated', pg_temp.sub(4601), pg_temp.id(4661), '  Retraso ', E'  Taco en la ruta \n');
  assert (select type || '|' || description from incidents where id = i::uuid) = 'Retraso|Taco en la ruta', 'FAIL: the incident was not trimmed';
  e := pg_temp.exc('authenticated', pg_temp.sub(4601), pg_temp.id(4662), 'entrega', E'  Sin firma \n');
  assert (select reason from trip_exceptions where id = e::uuid) = 'Sin firma', 'FAIL: the exception reason was not trimmed';
end $$;

\echo 'ALL INCIDENT AND EXCEPTION CHECKS PASSED'
rollback;
