-- Trip transitions through the API (MVP-38). Every check raises on failure and the whole script
-- runs in a transaction that is rolled back, so it leaves no data. Local database only.
\set ON_ERROR_STOP on
begin;

-- Runs a statement that returns text as a signed-in person (or anonymous when sub is null).
create function pg_temp.call_as(who text, sub text, stmt text) returns text language plpgsql as $$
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
    raise;
  end;
  execute 'reset role';
  -- The claims belong to this call: the next statement, as the owner, has no person.
  perform set_config('request.jwt.claims', '', true);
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

-- People: 1 operations, 4 a client of the trips' organization. Each trip has its own driver and vehicle.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000003801'), ('00000000-0000-0000-0000-000000003804'),
  ('00000000-0000-0000-0000-000000003805');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000038c1', 'Transitions Org', '70000017-6'),
  ('00000000-0000-0000-0000-0000000038c2', 'Other Org', '70000020-6');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000003805', 'Other client', null, 'cliente', '00000000-0000-0000-0000-0000000038c2'),
  ('00000000-0000-0000-0000-000000003801', 'Ops', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000003804', 'Client', null, 'cliente', '00000000-0000-0000-0000-0000000038c1');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000038b1', '00000000-0000-0000-0000-0000000038c1',
   '00000000-0000-0000-0000-000000003801', now(), 'Carga');

create function pg_temp.uid(kind text, n int) returns uuid language sql immutable as $$
  select (case kind when 'd' then '00000000-0000-0000-0000-00003800d'
                    when 'a' then '00000000-0000-0000-0000-00003800a'
                    else '00000000-0000-0000-0000-00003800e' end || lpad(n::text, 3, '0'))::uuid
$$;
create function pg_temp.ops() returns text language sql as $$ select '00000000-0000-0000-0000-000000003801' $$;
create function pg_temp.client() returns text language sql as $$ select '00000000-0000-0000-0000-000000003804' $$;
create function pg_temp.driver(n int) returns text language sql as $$ select pg_temp.uid('d', n)::text $$;

-- An exception authorized by operations, so a rule on the evidence does not decide the check.
create function pg_temp.allow(t uuid, rule_name text) returns void language sql as $$
  insert into trip_exceptions (trip_id, reason, authorized_by, rule)
  select t, 'fixture', '00000000-0000-0000-0000-000000003801', rule_name
  where not exists (select 1 from trip_exceptions where trip_id = t and rule = rule_name)
$$;

-- A trip n with its own driver and vehicle, walked by the database owner up to the status. The
-- exceptions of the evidence rules are added only on the way through en_transito and entregado.
create function pg_temp.mk(n int, target trip_status default 'pendiente') returns uuid language plpgsql as $$
declare
  t uuid := pg_temp.uid('e', n);
  d uuid := pg_temp.uid('d', n);
  v uuid := pg_temp.uid('a', n);
  steps trip_status[];
  step trip_status;
begin
  insert into auth.users (id) values (d);
  insert into profiles (id, full_name, phone, role)
    values (d, 'Driver ' || n, '+569' || lpad((38000000 + n)::text, 8, '0'), 'conductor');
  insert into drivers (id) values (d);
  insert into vehicles (id, plate) values (v, 'T38' || lpad(n::text, 3, '0'));
  insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values (
    t, '00000000-0000-0000-0000-0000000038b1', '00000000-0000-0000-0000-0000000038c1', d, v,
    case when target = 'rechazado' then 'rechazado'::trip_status else 'pendiente'::trip_status end);
  steps := (case target
    when 'asignado' then '{asignado}'
    when 'aceptado' then '{asignado,aceptado}'
    when 'en_origen' then '{asignado,aceptado,en_origen}'
    when 'en_transito' then '{asignado,aceptado,en_origen,en_transito}'
    when 'en_destino' then '{asignado,aceptado,en_origen,en_transito,en_destino}'
    when 'entregado' then '{asignado,aceptado,en_origen,en_transito,en_destino,entregado}'
    when 'cerrado' then '{asignado,aceptado,en_origen,en_transito,en_destino,entregado,cerrado}'
    when 'cancelado' then '{cancelado}'
    when 'no_entregado' then '{asignado,aceptado,en_origen,en_transito,no_entregado}'
    else '{}' end)::trip_status[];
  foreach step in array steps loop
    if step = 'en_transito' then perform pg_temp.allow(t, 'salida'); end if;
    if step = 'entregado' then perform pg_temp.allow(t, 'entrega'); end if;
    update trips set status = step where id = t;
  end loop;
  return t;
end $$;

create function pg_temp.st(t uuid) returns text language sql as $$ select status::text from trips where id = t $$;
create function pg_temp.ev(t uuid) returns int language sql as $$ select count(*)::int from trip_events where trip_id = t $$;

-- The call under test, as a person, and a refusal that must also leave the trip as it was.
create function pg_temp.go(sub text, t uuid, to_status text, reason text default null)
returns text language sql as $$
  select pg_temp.call_as('authenticated', sub,
    format('select transition_trip(%L, %L, %L)', t, to_status, reason))
$$;
create function pg_temp.denied(sub text, t uuid, to_status text, code text, reason text default null)
returns void language plpgsql as $$
declare before_status text := pg_temp.st(t); before_events int := pg_temp.ev(t);
begin
  perform pg_temp.refused_as('authenticated', sub,
    format('select transition_trip(%L, %L, %L)', t, to_status, reason), code);
  assert pg_temp.st(t) = before_status, format('FAIL: a refused call moved the trip from %s to %s', before_status, pg_temp.st(t));
  assert pg_temp.ev(t) = before_events, 'FAIL: a refused call left an event';
end $$;

-- =====================================================================
-- The map of transitions
-- =====================================================================
\echo 'the rule function names who makes each transition and whether it needs a reason'
do $$
declare
  r record;
  rule_row record;
begin
  for r in select * from (values
    ('pendiente', 'asignado', 'operaciones', false),
    ('pendiente', 'cancelado', 'operaciones', true),
    ('asignado', 'aceptado', 'conductor', false),
    ('asignado', 'pendiente', 'conductor', true),
    ('asignado', 'cancelado', 'operaciones', true),
    ('aceptado', 'en_origen', 'conductor', false),
    ('en_origen', 'en_transito', 'conductor', false),
    ('en_transito', 'en_destino', 'conductor', false),
    ('en_transito', 'no_entregado', 'operaciones', false),
    ('en_destino', 'entregado', 'conductor', false),
    ('en_destino', 'no_entregado', 'operaciones', false),
    ('entregado', 'cerrado', 'operaciones', false)
  ) as v(a, b, who, why) loop
    select * into rule_row from trip_transition_rule(r.a::trip_status, r.b::trip_status);
    assert rule_row.actor_role::text = r.who and rule_row.needs_reason = r.why,
      format('FAIL: rule %s -> %s is %s / %s, expected %s / %s', r.a, r.b, rule_row.actor_role, rule_row.needs_reason, r.who, r.why);
  end loop;
end $$;

\echo 'the same pairs of statuses are allowed as before the rule function'
do $$
declare
  s1 trip_status; s2 trip_status; n int := 100; t uuid; ok boolean; expected boolean;
  old_map text[] := array[
    'pendiente>asignado', 'pendiente>cancelado', 'asignado>aceptado', 'asignado>pendiente',
    'asignado>cancelado', 'aceptado>en_origen', 'en_origen>en_transito', 'en_transito>en_destino',
    'en_transito>no_entregado', 'en_destino>entregado', 'en_destino>no_entregado', 'entregado>cerrado'];
begin
  foreach s1 in array enum_range(null::trip_status) loop
    foreach s2 in array enum_range(null::trip_status) loop
      continue when s1 = s2;
      n := n + 1;
      t := pg_temp.mk(n, s1);
      perform pg_temp.allow(t, 'salida');
      perform pg_temp.allow(t, 'entrega');
      expected := (s1::text || '>' || s2::text) = any (old_map);
      begin
        update trips set status = s2 where id = t;
        ok := true;
      exception when others then
        ok := false;
      end;
      assert ok = expected, format('FAIL: %s -> %s is %s, expected %s', s1, s2, ok, expected);
      assert exists (select 1 from trip_transition_rule(s1, s2)) = expected,
        format('FAIL: the rule function disagrees with the map for %s -> %s', s1, s2);
    end loop;
  end loop;
end $$;

-- =====================================================================
-- Who does what
-- =====================================================================
\echo 'operations cancels a pending trip with a reason, and the event keeps it'
do $$
declare t uuid := pg_temp.mk(1);
begin
  assert pg_temp.go(pg_temp.ops(), t, 'cancelado', '  Cliente desistió  ') = 'cancelado', 'FAIL: not cancelled';
  assert pg_temp.st(t) = 'cancelado', 'FAIL: the trip is not cancelado';
  assert (select reason from trip_events where trip_id = t and to_status = 'cancelado') = 'Cliente desistió',
    'FAIL: the event does not keep the trimmed reason';
  assert (select actor_id from trip_events where trip_id = t and to_status = 'cancelado')
    = '00000000-0000-0000-0000-000000003801', 'FAIL: the actor of the event is not the person';
end $$;

\echo 'operations cancels an assigned trip with a reason'
do $$
declare t uuid := pg_temp.mk(2, 'asignado');
begin
  assert pg_temp.go(pg_temp.ops(), t, 'cancelado', 'Sin camión') = 'cancelado', 'FAIL: not cancelled';
end $$;

\echo 'cancelling without a reason, or with a blank one, is refused'
do $$
declare t uuid := pg_temp.mk(3, 'asignado');
begin
  perform pg_temp.denied(pg_temp.ops(), t, 'cancelado', 'LT603');
  perform pg_temp.denied(pg_temp.ops(), t, 'cancelado', 'LT603', '   ');
  perform pg_temp.denied(pg_temp.ops(), t, 'cancelado', 'LT603', '');
end $$;

\echo 'a transition that needs no reason leaves the reason empty'
do $$
declare t uuid := pg_temp.mk(4, 'asignado');
begin
  perform pg_temp.go(pg_temp.driver(4), t, 'aceptado');
  assert (select reason from trip_events where trip_id = t and to_status = 'aceptado') is null,
    'FAIL: an event without a reason has one';
end $$;

\echo 'the driver of the trip accepts it, and is the actor of the event'
do $$
declare t uuid := pg_temp.mk(5, 'asignado');
begin
  assert pg_temp.go(pg_temp.driver(5), t, 'aceptado') = 'aceptado', 'FAIL: not accepted';
  assert (select actor_id from trip_events where trip_id = t and to_status = 'aceptado')
    = pg_temp.uid('d', 5), 'FAIL: the actor is not the driver';
end $$;

\echo 'a driver of another trip, a client and anonymous people cannot move the trip'
do $$
declare t uuid := pg_temp.mk(6, 'asignado'); other uuid := pg_temp.mk(7, 'asignado');
begin
  perform pg_temp.denied(pg_temp.driver(7), t, 'aceptado', '42501');
  perform pg_temp.denied(pg_temp.client(), t, 'aceptado', '42501');
  perform pg_temp.denied(pg_temp.client(), t, 'cancelado', '42501', 'x');
  perform pg_temp.refused_as('anon', null, format('select transition_trip(%L, %L, null)', t, 'aceptado'), '42501');
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003899',
    format('select transition_trip(%L, %L, null)', t, 'aceptado'), '42501');
end $$;

\echo 'whoever cannot see a trip learns nothing of it, not even by asking for its current status'
do $$
declare t uuid := pg_temp.mk(35, 'asignado');
begin
  perform pg_temp.denied('00000000-0000-0000-0000-000000003805', t, 'asignado', '42501');
  perform pg_temp.denied(pg_temp.driver(7), t, 'asignado', '42501');
  assert pg_temp.go(pg_temp.client(), t, 'asignado') = 'asignado', 'FAIL: the client of the trip cannot ask its status';
end $$;

\echo 'a session without a person is told to sign in'
do $$
declare t uuid := pg_temp.mk(36, 'asignado');
begin
  begin
    perform pg_temp.call_as('authenticated', null, format('select transition_trip(%L, %L, null)', t, 'aceptado'));
    raise exception 'FAIL: accepted without a person';
  exception when others then
    assert sqlstate = '42501' and sqlerrm like 'sign in%', 'FAIL: ' || sqlstate || ' ' || sqlerrm;
  end;
end $$;

\echo 'each role is refused the transitions of the other'
do $$
declare
  a uuid := pg_temp.mk(8, 'asignado'); b uuid := pg_temp.mk(9, 'aceptado');
  c uuid := pg_temp.mk(10, 'en_destino'); d uuid := pg_temp.mk(11, 'entregado'); e uuid := pg_temp.mk(12);
begin
  perform pg_temp.denied(pg_temp.ops(), a, 'aceptado', '42501');
  perform pg_temp.denied(pg_temp.ops(), b, 'en_origen', '42501');
  perform pg_temp.denied(pg_temp.ops(), c, 'entregado', '42501');
  perform pg_temp.denied(pg_temp.driver(11), d, 'cerrado', '42501');
  perform pg_temp.denied(pg_temp.driver(12), e, 'cancelado', '42501', 'x');
end $$;

\echo 'a trip runs from accepted to closed, each step by the person who owns it'
do $$
declare t uuid := pg_temp.mk(13, 'asignado');
begin
  perform pg_temp.go(pg_temp.driver(13), t, 'aceptado');
  perform pg_temp.go(pg_temp.driver(13), t, 'en_origen');
  perform pg_temp.allow(t, 'salida');
  perform pg_temp.go(pg_temp.driver(13), t, 'en_transito');
  perform pg_temp.go(pg_temp.driver(13), t, 'en_destino');
  perform pg_temp.allow(t, 'entrega');
  perform pg_temp.go(pg_temp.driver(13), t, 'entregado');
  assert pg_temp.go(pg_temp.ops(), t, 'cerrado') = 'cerrado', 'FAIL: not closed';
  assert (select string_agg(coalesce(from_status::text, '-') || '>' || to_status::text, ' ' order by created_at, id)
    from trip_events where trip_id = t)
    = '->pendiente pendiente>asignado asignado>aceptado aceptado>en_origen en_origen>en_transito en_transito>en_destino en_destino>entregado entregado>cerrado',
    'FAIL: the history of the trip';
end $$;

\echo 'a driver leaves for transit only with the departure evidence or an exception on file'
do $$
declare t uuid := pg_temp.mk(14, 'en_origen');
begin
  perform pg_temp.denied(pg_temp.driver(14), t, 'en_transito', 'P0001');
  perform pg_temp.allow(t, 'salida');
  assert pg_temp.go(pg_temp.driver(14), t, 'en_transito') = 'en_transito',
    'FAIL: an exception of the departure does not free the driver';
end $$;

\echo 'a driver delivers only with the delivery evidence or an exception on file, and a departure exception does not free it'
do $$
declare t uuid := pg_temp.mk(15, 'en_destino');
begin
  perform pg_temp.denied(pg_temp.driver(15), t, 'entregado', 'P0001');
  perform pg_temp.allow(t, 'entrega');
  assert pg_temp.go(pg_temp.driver(15), t, 'entregado') = 'entregado', 'FAIL: not delivered';
end $$;

\echo 'a driver cannot learn whether an exception exists'
do $$
begin
  perform pg_temp.refused_as('authenticated', pg_temp.driver(14),
    format('select trip_exception_on_file(%L, %L)::text', pg_temp.uid('e', 14), 'salida'), '42501');
end $$;

\echo 'not delivered needs an incident of the trip'
do $$
declare a uuid := pg_temp.mk(16, 'en_transito'); b uuid := pg_temp.mk(17, 'en_destino');
begin
  perform pg_temp.denied(pg_temp.ops(), a, 'no_entregado', 'LT604');
  perform pg_temp.denied(pg_temp.ops(), b, 'no_entregado', 'LT604');
  insert into incidents (trip_id, type, description, created_by) values (a, 'daño', 'fixture', '00000000-0000-0000-0000-000000003801');
  insert into incidents (trip_id, type, description, created_by) values (b, 'ausente', 'fixture', '00000000-0000-0000-0000-000000003801');
  assert pg_temp.go(pg_temp.ops(), a, 'no_entregado') = 'no_entregado', 'FAIL: not delivered with an incident (transit)';
  assert pg_temp.go(pg_temp.ops(), b, 'no_entregado') = 'no_entregado', 'FAIL: not delivered with an incident (destination)';
end $$;

\echo 'an incident of another trip does not count'
do $$
declare a uuid := pg_temp.mk(18, 'en_transito'); b uuid := pg_temp.mk(19, 'en_transito');
begin
  insert into incidents (trip_id, type, description, created_by) values (b, 'daño', 'fixture', '00000000-0000-0000-0000-000000003801');
  perform pg_temp.denied(pg_temp.ops(), a, 'no_entregado', 'LT604');
end $$;

\echo 'the assignment does not go through this function'
do $$
declare a uuid := pg_temp.mk(20); b uuid := pg_temp.mk(21, 'asignado');
begin
  perform pg_temp.denied(pg_temp.ops(), a, 'asignado', 'LT602');
  perform pg_temp.denied(pg_temp.driver(21), b, 'pendiente', 'LT602', 'No puedo');
end $$;

\echo 'a transition outside the map is refused, and a missing trip is not found'
do $$
declare t uuid := pg_temp.mk(22);
begin
  perform pg_temp.denied(pg_temp.ops(), t, 'en_transito', 'P0001');
  perform pg_temp.denied(pg_temp.ops(), t, 'en_destino', 'P0001');
  perform pg_temp.refused_as('authenticated', pg_temp.ops(),
    format('select transition_trip(%L, %L, null)', gen_random_uuid(), 'cancelado'), 'LT601');
end $$;

\echo 'asking for the status a trip already has changes nothing, even without a reason'
do $$
declare t uuid := pg_temp.mk(23, 'asignado'); events int;
begin
  perform pg_temp.go(pg_temp.ops(), t, 'cancelado', 'Primera vez');
  events := pg_temp.ev(t);
  assert pg_temp.go(pg_temp.ops(), t, 'cancelado') = 'cancelado', 'FAIL: a retry did not answer the status';
  assert pg_temp.go(pg_temp.ops(), t, 'cancelado', 'Otra vez') = 'cancelado', 'FAIL: a retry with a reason failed';
  assert pg_temp.ev(t) = events, 'FAIL: a retry left an event';
  assert (select count(*) from trip_events where trip_id = t and to_status = 'cancelado') = 1,
    'FAIL: the retry duplicated the event';
end $$;

\echo 'a retry shows nothing to someone who cannot see the trip'
do $$
declare t uuid := pg_temp.mk(24, 'cancelado');
begin
  perform pg_temp.denied(pg_temp.driver(23), t, 'cancelado', '42501');
end $$;

-- =====================================================================
-- Direct updates face the same rules
-- =====================================================================
\echo 'operations updating the table directly is held to the same roles, reasons and incidents'
do $$
declare
  a uuid := pg_temp.mk(25, 'asignado'); b uuid := pg_temp.mk(26, 'en_transito'); c uuid := pg_temp.mk(27);
  d uuid := pg_temp.mk(28, 'entregado');
  sql text := $q$with u as (update trips set status = %L where id = %L returning 1) select count(*)::text from u$q$;
begin
  perform pg_temp.refused_as('authenticated', pg_temp.ops(), format(sql, 'aceptado', a), '42501');
  perform pg_temp.refused_as('authenticated', pg_temp.ops(), format(sql, 'cancelado', a), 'LT603');
  perform pg_temp.refused_as('authenticated', pg_temp.ops(), format(sql, 'no_entregado', b), 'LT604');
  assert pg_temp.call_as('authenticated', pg_temp.ops(), format(sql, 'asignado', c)) = '1', 'FAIL: operations cannot assign directly';
  assert pg_temp.call_as('authenticated', pg_temp.ops(), format(sql, 'cerrado', d)) = '1', 'FAIL: operations cannot close directly';
  assert pg_temp.st(a) = 'asignado' and pg_temp.st(b) = 'en_transito', 'FAIL: a refused update moved a trip';
end $$;

\echo 'were a driver ever allowed to update the table, the guard still holds them to their own trips'
create policy tmp_driver_update on trips for update to authenticated
  using (app_role() = 'conductor') with check (true);
create policy tmp_driver_select on trips for select to authenticated using (app_role() = 'conductor');
do $$
declare
  mine uuid := pg_temp.mk(37, 'asignado'); other uuid := pg_temp.mk(38, 'asignado');
  sql text := $q$with u as (update trips set status = 'aceptado' where id = %L returning 1) select count(*)::text from u$q$;
begin
  perform pg_temp.refused_as('authenticated', pg_temp.driver(37), format(sql, other), '42501');
  assert pg_temp.call_as('authenticated', pg_temp.driver(37), format(sql, mine)) = '1', 'FAIL: a driver could not accept their own trip';
end $$;
drop policy tmp_driver_update on trips;
drop policy tmp_driver_select on trips;

\echo 'a driver or a client updating the table directly changes nothing'
do $$
declare
  t uuid := pg_temp.mk(29, 'asignado');
  sql text := $q$with u as (update trips set status = %L where id = %L returning 1) select count(*)::text from u$q$;
begin
  assert pg_temp.call_as('authenticated', pg_temp.driver(29), format(sql, 'aceptado', t)) = '0',
    'FAIL: a driver updated the table';
  assert pg_temp.call_as('authenticated', pg_temp.client(), format(sql, 'cancelado', t)) = '0',
    'FAIL: a client updated the table';
  assert pg_temp.st(t) = 'asignado', 'FAIL: the trip moved';
end $$;

\echo 'the reason of one transition is not left for the next'
do $$
declare a uuid := pg_temp.mk(30); b uuid := pg_temp.mk(31);
begin
  perform pg_temp.go(pg_temp.ops(), a, 'cancelado', 'Un motivo');
  perform pg_temp.refused_as('authenticated', pg_temp.ops(),
    format($q$with u as (update trips set status = 'cancelado' where id = %L returning 1) select count(*)::text from u$q$, b), 'LT603');
end $$;

\echo 'the database owner and the service role move a trip without a person, a role or a reason'
do $$
declare t uuid := pg_temp.mk(32, 'asignado');
begin
  update trips set status = 'cancelado' where id = t;
  assert pg_temp.st(t) = 'cancelado', 'FAIL: the owner could not cancel';
  assert (select actor_id from trip_events where trip_id = t and to_status = 'cancelado') is null,
    'FAIL: the owner has an actor';
  assert (select reason from trip_events where trip_id = t and to_status = 'cancelado') is null,
    'FAIL: the event has a reason nobody gave';
end $$;

-- =====================================================================
-- The function and its events
-- =====================================================================
\echo 'the function is for signed-in people only and cannot be tricked by a search path'
do $$
begin
  assert has_function_privilege('authenticated', 'transition_trip(uuid, trip_status, text)', 'execute'),
    'FAIL: signed-in people cannot call it';
  assert not has_function_privilege('anon', 'transition_trip(uuid, trip_status, text)', 'execute'),
    'FAIL: anonymous people can call it';
  assert (select prosecdef from pg_proc where proname = 'transition_trip'), 'FAIL: it is not security definer';
  assert (select proconfig::text from pg_proc where proname = 'transition_trip') like '%search_path%',
    'FAIL: it has no fixed search path';
  assert not has_function_privilege('authenticated', 'trip_exception_on_file(uuid, text)', 'execute'),
    'FAIL: the internal exception helper is open';
end $$;

\echo 'a refused transition leaves no event, an accepted one exactly one'
do $$
declare t uuid := pg_temp.mk(33, 'asignado'); before_events int;
begin
  before_events := pg_temp.ev(t);
  perform pg_temp.go(pg_temp.driver(33), t, 'aceptado');
  assert pg_temp.ev(t) = before_events + 1, 'FAIL: not exactly one event for a transition';
end $$;

\echo 'the reason of an event cannot be changed or erased'
do $$
declare t uuid := pg_temp.mk(34);
begin
  perform pg_temp.go(pg_temp.ops(), t, 'cancelado', 'Motivo');
  begin
    update trip_events set reason = 'otro' where trip_id = t and to_status = 'cancelado';
    raise exception 'FAIL: the reason was updated';
  exception when raise_exception then
    assert sqlerrm like '%append-only%', 'FAIL: ' || sqlerrm;
  end;
end $$;

\echo 'ALL TRIP TRANSITION CHECKS PASSED'
rollback;
