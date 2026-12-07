-- Approving and rejecting a transport request (MVP-36). Every check raises on failure and the
-- whole script runs in a transaction that is rolled back, so it leaves no data. Local database only.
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

-- decide_transport_request(request, decision, reason), as the first operations person by default.
create function pg_temp.decide(req uuid, decision text, reason text default null,
  sub text default '00000000-0000-0000-0000-000000003601') returns text language sql as $$
  select pg_temp.call_as('authenticated', sub,
    format('select decide_transport_request(%L, %L, %L)', req, decision, reason))
$$;

create function pg_temp.refused_decide(req uuid, decision text, reason text, expected text) returns void language sql as $$
  select pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003601',
    format('select decide_transport_request(%L, %L, %L)', req, decision, reason), expected)
$$;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000003601'),  -- operations
  ('00000000-0000-0000-0000-000000003602'),  -- another operations person
  ('00000000-0000-0000-0000-000000003603'),  -- client
  ('00000000-0000-0000-0000-000000003604');  -- driver
insert into clients (id, name, rut) values
  ('00000000-0000-0000-0000-0000000036c1', 'Decide A', '70000014-1');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000003601', 'Ops One', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000003602', 'Ops Two', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000003603', 'Client A', null, 'cliente', '00000000-0000-0000-0000-0000000036c1'),
  ('00000000-0000-0000-0000-000000003604', 'Driver', '+56911111111', 'conductor', null);

-- One request per case, so a check never depends on another.
create function pg_temp.request(n int, st request_status default 'enviada', reason text default null) returns uuid language plpgsql as $$
declare new_id uuid := ('00000000-0000-0000-0000-00000036e' || lpad(n::text, 3, '0'))::uuid;
begin
  insert into transport_requests (id, client_id, created_by, origin_address, destination_address,
    pickup_at, cargo_description, status, reject_reason)
  values (new_id, '00000000-0000-0000-0000-0000000036c1', '00000000-0000-0000-0000-000000003603',
    'Origin', 'Destination', now() + interval '1 day', 'Cargo ' || n, st, reason);
  return new_id;
end $$;

create function pg_temp.row_of(req uuid) returns transport_requests language sql as $$
  select * from transport_requests where id = req
$$;

\echo 'who can call the function'
do $$
begin
  assert not has_function_privilege('anon', 'public.decide_transport_request(uuid, text, text)', 'EXECUTE'),
    'FAIL: anonymous callers can execute decide_transport_request';
  assert has_function_privilege('authenticated', 'public.decide_transport_request(uuid, text, text)', 'EXECUTE'),
    'FAIL: signed-in people cannot execute decide_transport_request';
  assert (select not prosecdef from pg_proc where oid = 'public.decide_transport_request(uuid, text, text)'::regprocedure),
    'FAIL: decide_transport_request must run with the permissions of the caller';
end $$;

\echo 'operations approves a sent request and the decision is recorded'
do $$
declare
  req uuid := pg_temp.request(1);
  r transport_requests;
begin
  assert pg_temp.decide(req, 'aprobada') = 'aprobada', 'FAIL: the result is not the new state';
  r := pg_temp.row_of(req);
  assert r.status = 'aprobada', 'FAIL: not approved';
  assert r.reject_reason is null, 'FAIL: an approval has no rejection reason';
  assert r.decided_by = '00000000-0000-0000-0000-000000003601', 'FAIL: who decided is not recorded';
  assert r.decided_at = now(), 'FAIL: when it was decided is not recorded';
end $$;

\echo 'the reason is ignored when approving'
do $$
declare req uuid := pg_temp.request(2);
begin
  perform pg_temp.decide(req, 'aprobada', 'this should not be kept');
  assert (pg_temp.row_of(req)).reject_reason is null, 'FAIL: an approval kept a reason';
end $$;

\echo 'operations rejects a sent request with a reason, saved without the blanks around it'
do $$
declare
  req uuid := pg_temp.request(3);
  r transport_requests;
begin
  assert pg_temp.decide(req, 'rechazada', E'  \u00a0 Sin camiones esa semana \u00a0  ') = 'rechazada', 'FAIL: the result is not the new state';
  r := pg_temp.row_of(req);
  assert r.status = 'rechazada', 'FAIL: not rejected';
  assert r.reject_reason = 'Sin camiones esa semana', format('FAIL: reason kept as %L', r.reject_reason);
  assert r.decided_by = '00000000-0000-0000-0000-000000003601' and r.decided_at = now(), 'FAIL: decision not recorded';
end $$;

\echo 'a rejection needs a reason of one to five hundred characters'
do $$
declare req uuid := pg_temp.request(4);
begin
  perform pg_temp.refused_decide(req, 'rechazada', null, 'LT503');
  perform pg_temp.refused_decide(req, 'rechazada', '', 'LT503');
  perform pg_temp.refused_decide(req, 'rechazada', '     ', 'LT503');
  perform pg_temp.refused_decide(req, 'rechazada', E'\u00a0 \t\n', 'LT503');
  perform pg_temp.refused_decide(req, 'rechazada', repeat('a', 501), 'LT503');
  perform pg_temp.refused_decide(req, 'rechazada', ' ' || repeat('a', 501) || ' ', 'LT503');
  assert (pg_temp.row_of(req)).status = 'enviada' and (pg_temp.row_of(req)).decided_by is null,
    'FAIL: a refused rejection changed the request';
  assert pg_temp.decide(req, 'rechazada', ' ' || repeat('a', 500) || ' ') = 'rechazada', 'FAIL: 500 characters refused';
  assert length((pg_temp.row_of(req)).reject_reason) = 500, 'FAIL: the reason was cut';
end $$;

\echo 'repeating the same decision changes nothing'
do $$
declare
  approved uuid := pg_temp.request(5);
  rejected uuid := pg_temp.request(6);
  r transport_requests;
begin
  perform pg_temp.decide(approved, 'aprobada');
  perform pg_temp.decide(rejected, 'rechazada', 'First reason');
  update transport_requests set decided_at = '2026-01-01 10:00+00' where id in (approved, rejected);

  assert pg_temp.decide(approved, 'aprobada', null, '00000000-0000-0000-0000-000000003602') = 'aprobada',
    'FAIL: repeating an approval is refused';
  r := pg_temp.row_of(approved);
  assert r.decided_at = '2026-01-01 10:00+00' and r.decided_by = '00000000-0000-0000-0000-000000003601',
    'FAIL: repeating an approval changed who or when';

  assert pg_temp.decide(rejected, 'rechazada', 'A different reason', '00000000-0000-0000-0000-000000003602') = 'rechazada',
    'FAIL: repeating a rejection is refused';
  r := pg_temp.row_of(rejected);
  assert r.reject_reason = 'First reason', 'FAIL: repeating a rejection changed the reason';
  assert r.decided_at = '2026-01-01 10:00+00' and r.decided_by = '00000000-0000-0000-0000-000000003601',
    'FAIL: repeating a rejection changed who or when';
end $$;

\echo 'a decision cannot be reversed'
do $$
declare
  approved uuid := pg_temp.request(7);
  rejected uuid := pg_temp.request(8);
begin
  perform pg_temp.decide(approved, 'aprobada');
  perform pg_temp.decide(rejected, 'rechazada', 'No');
  perform pg_temp.refused_decide(approved, 'rechazada', 'Changed my mind', 'LT504');
  perform pg_temp.refused_decide(rejected, 'aprobada', null, 'LT504');
  assert (pg_temp.row_of(approved)).status = 'aprobada' and (pg_temp.row_of(approved)).reject_reason is null,
    'FAIL: an approval was reversed';
  assert (pg_temp.row_of(rejected)).status = 'rechazada' and (pg_temp.row_of(rejected)).reject_reason = 'No',
    'FAIL: a rejection was reversed';
end $$;

\echo 'a request that moved on is not decided again'
do $$
declare s request_status; req uuid; n int := 20;
begin
  foreach s in array array['en_ejecucion', 'completada', 'cancelada']::request_status[] loop
    req := pg_temp.request(n, s);
    perform pg_temp.refused_decide(req, 'aprobada', null, 'LT504');
    perform pg_temp.refused_decide(req, 'rechazada', 'Too late', 'LT504');
    assert (pg_temp.row_of(req)).status = s and (pg_temp.row_of(req)).decided_by is null,
      format('FAIL: a %s request was changed', s);
    n := n + 1;
  end loop;
end $$;

\echo 'decisions and requests that do not exist'
do $$
declare req uuid := pg_temp.request(30);
begin
  perform pg_temp.refused_decide(req, 'cancelada', null, 'LT501');
  perform pg_temp.refused_decide(req, 'enviada', null, 'LT501');
  perform pg_temp.refused_decide(req, 'APROBADA', null, 'LT501');
  perform pg_temp.refused_decide(req, '', null, 'LT501');
  perform pg_temp.refused_decide(req, null, null, 'LT501');
  perform pg_temp.refused_decide('00000000-0000-0000-0000-00000036ffff', 'aprobada', null, 'LT502');
  perform pg_temp.refused_decide(null, 'aprobada', null, 'LT502');
  assert (pg_temp.row_of(req)).status = 'enviada', 'FAIL: a refused decision changed the request';
end $$;

\echo 'only operations decides'
do $$
declare req uuid := pg_temp.request(31);
begin
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003603',
    format('select decide_transport_request(%L, %L, null)', req, 'aprobada'), '42501');
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003603',
    format('select decide_transport_request(%L, %L, %L)', req, 'rechazada', 'x'), '42501');
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-000000003604',
    format('select decide_transport_request(%L, %L, null)', req, 'aprobada'), '42501');
  perform pg_temp.refused_as('authenticated', '00000000-0000-0000-0000-0000000036aa',
    format('select decide_transport_request(%L, %L, null)', req, 'aprobada'), '42501');
  perform pg_temp.refused_as('anon', null,
    format('select decide_transport_request(%L, %L, null)', req, 'aprobada'), '42501');
  assert (pg_temp.row_of(req)).status = 'enviada' and (pg_temp.row_of(req)).decided_by is null,
    'FAIL: someone who is not operations changed the request';
end $$;

\echo 'a decision is recorded as a pair'
do $$
declare req uuid := pg_temp.request(32);
begin
  begin
    update transport_requests set decided_by = '00000000-0000-0000-0000-000000003601' where id = req;
    raise exception 'FAIL: decided_by without decided_at was accepted';
  exception when check_violation then null;
  end;
  begin
    update transport_requests set decided_at = now() where id = req;
    raise exception 'FAIL: decided_at without decided_by was accepted';
  exception when check_violation then null;
  end;
end $$;

\echo 'requests that nobody decided stay without a decision'
do $$
begin
  assert (select count(*) from transport_requests where decided_by is null and decided_at is null) >= 1,
    'FAIL: no request without a decision';
  assert (select count(*) from transport_requests where status = 'enviada' and decided_by is not null) = 0,
    'FAIL: a sent request has a decision';
end $$;

\echo 'ALL DECIDE REQUEST CHECKS PASSED'
rollback;
