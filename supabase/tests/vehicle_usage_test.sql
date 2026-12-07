-- Vehicle assignments, active trips and usage history (MVP-24). Every check raises on failure
-- and the whole script runs in a transaction that is rolled back. Local database only.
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

-- Short ids: 1 ops, 2 and 3 drivers, 4 client user.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000002501'), ('00000000-0000-0000-0000-000000002502'),
  ('00000000-0000-0000-0000-000000002503'), ('00000000-0000-0000-0000-000000002504');
insert into clients (id, name, rut) values ('00000000-0000-0000-0000-0000000025c1', 'Usage Org', '70000018-4');
insert into profiles (id, full_name, phone, role, client_id) values
  ('00000000-0000-0000-0000-000000002501', 'Ops', null, 'operaciones', null),
  ('00000000-0000-0000-0000-000000002502', 'Driver A', '+56911110001', 'conductor', null),
  ('00000000-0000-0000-0000-000000002503', 'Driver B', '+56911110002', 'conductor', null),
  ('00000000-0000-0000-0000-000000002504', 'Client', null, 'cliente', '00000000-0000-0000-0000-0000000025c1');
insert into drivers (id) values
  ('00000000-0000-0000-0000-000000002502'), ('00000000-0000-0000-0000-000000002503');
insert into vehicles (id, plate) values
  ('00000000-0000-0000-0000-0000000025a1', 'USE001'),
  ('00000000-0000-0000-0000-0000000025a2', 'USE002'),
  ('00000000-0000-0000-0000-0000000025a3', 'USE003'),
  ('00000000-0000-0000-0000-0000000025a4', 'USE004');
insert into sites (id, client_id, name, address) values
  ('00000000-0000-0000-0000-000000002551', '00000000-0000-0000-0000-0000000025c1', 'Planta', 'Origen 1'),
  ('00000000-0000-0000-0000-000000002552', '00000000-0000-0000-0000-0000000025c1', 'Obra', 'Destino 2');
insert into transport_requests (id, client_id, created_by, origin_site_id, destination_site_id, destination_address, pickup_at, cargo_description) values
  ('00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025c1',
   '00000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000002551',
   '00000000-0000-0000-0000-000000002552', null, now(), 'Carga');

create function pg_temp.trip(suffix text, driver text, vehicle text, state trip_status default 'asignado')
returns void language sql as $$
  insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values (
    ('00000000-0000-0000-0000-0000000025' || suffix)::uuid,
    '00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025c1',
    ('00000000-0000-0000-0000-00000000250' || driver)::uuid,
    ('00000000-0000-0000-0000-0000000025a' || vehicle)::uuid, state)
$$;
create function pg_temp.move(suffix text, state trip_status)
returns void language sql as $$
  update trips set status = state where id = ('00000000-0000-0000-0000-0000000025' || suffix)::uuid
$$;
create function pg_temp.open_assignments(driver text)
returns bigint language sql as $$
  select count(*) from driver_vehicle_assignments
  where driver_id = ('00000000-0000-0000-0000-00000000250' || driver)::uuid and unassigned_at is null
$$;

\echo 'the single vehicle column is gone'
do $$
begin
  assert not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'drivers' and column_name = 'assigned_vehicle_id'),
    'FAIL: drivers.assigned_vehicle_id remains';
end $$;

\echo 'a driver holds several vehicles and a vehicle is shared'
insert into driver_vehicle_assignments (driver_id, vehicle_id) values
  ('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-0000000025a1'),
  ('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-0000000025a1'),
  ('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-0000000025a2');
select pg_temp.refused($$insert into driver_vehicle_assignments (driver_id, vehicle_id)
  values ('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-0000000025a1')$$, '23505');

\echo 'assignments keep their history'
update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-000000002502' and vehicle_id = '00000000-0000-0000-0000-0000000025a2';
insert into driver_vehicle_assignments (driver_id, vehicle_id)
  values ('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-0000000025a2');
do $$
begin
  assert (select count(*) from driver_vehicle_assignments
    where driver_id = '00000000-0000-0000-0000-000000002502' and vehicle_id = '00000000-0000-0000-0000-0000000025a2') = 2,
    'FAIL: history of a reassigned vehicle';
end $$;
select pg_temp.refused($$delete from driver_vehicle_assignments$$, 'LT303');
select pg_temp.refused($$update driver_vehicle_assignments set unassigned_at = null where unassigned_at is not null$$, 'LT303');
select pg_temp.refused($$update driver_vehicle_assignments set unassigned_at = now() + interval '1 day' where unassigned_at is not null$$, 'LT303');
select pg_temp.refused($$update driver_vehicle_assignments set assigned_at = now() - interval '1 year' where unassigned_at is null$$, 'LT303');
select pg_temp.refused($$update driver_vehicle_assignments set unassigned_at = now(), vehicle_id = '00000000-0000-0000-0000-0000000025a3' where unassigned_at is null$$, 'LT303');
select pg_temp.refused($$insert into driver_vehicle_assignments (driver_id, vehicle_id, unassigned_at)
  values ('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-0000000025a3', now())$$, 'LT303');

\echo 'a trip beyond pending needs a driver and a vehicle'
select pg_temp.refused($$insert into trips (request_id, client_id, driver_id, status) values
  ('00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025c1', '00000000-0000-0000-0000-000000002502', 'asignado')$$, '23514');

\echo 'a missing assignment is created by the trip'
select pg_temp.trip('d1', '2', '3');
do $$
begin
  assert exists (select 1 from driver_vehicle_assignments
    where driver_id = '00000000-0000-0000-0000-000000002502' and vehicle_id = '00000000-0000-0000-0000-0000000025a3'
      and unassigned_at is null and source = 'viaje'), 'FAIL: automatic assignment';
  assert pg_temp.open_assignments('2') = 3, 'FAIL: driver A should hold three vehicles';
end $$;

\echo 'an assignment in use cannot be removed'
select pg_temp.refused($$update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-000000002502' and vehicle_id = '00000000-0000-0000-0000-0000000025a3' and unassigned_at is null$$, 'LT304');

\echo 'assigning a pending trip later also assigns the vehicle'
insert into trips (id, request_id, client_id) values
  ('00000000-0000-0000-0000-0000000025d2', '00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025c1');
update trips set driver_id = '00000000-0000-0000-0000-000000002503', vehicle_id = '00000000-0000-0000-0000-0000000025a2',
  status = 'asignado' where id = '00000000-0000-0000-0000-0000000025d2';
do $$
begin
  assert pg_temp.open_assignments('3') = 2, 'FAIL: vehicle assigned with a pending trip';
end $$;

\echo 'a pending trip holds its assignment too'
insert into trips (id, request_id, client_id, driver_id, vehicle_id) values
  ('00000000-0000-0000-0000-0000000025d6', '00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025c1',
   '00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-0000000025a3');
select pg_temp.refused($$update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-000000002503' and vehicle_id = '00000000-0000-0000-0000-0000000025a3' and unassigned_at is null$$, 'LT304');
update trips set driver_id = null, vehicle_id = null where id = '00000000-0000-0000-0000-0000000025d6';
update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-000000002503' and vehicle_id = '00000000-0000-0000-0000-0000000025a3' and unassigned_at is null;

\echo 'several trips may be scheduled but only one is active'
select pg_temp.trip('d3', '2', '1');
select pg_temp.trip('d4', '3', '3');
select pg_temp.move('d1', 'aceptado');
select pg_temp.refused($$select pg_temp.move('d3', 'aceptado')$$, '23505');
select pg_temp.refused($$select pg_temp.move('d4', 'aceptado')$$, '23505');  -- vehicle 3 is busy

\echo 'driver and vehicle are fixed once accepted'
select pg_temp.refused($$update trips set vehicle_id = '00000000-0000-0000-0000-0000000025a1' where id = '00000000-0000-0000-0000-0000000025d1'$$, 'LT305');
select pg_temp.refused($$update trips set driver_id = '00000000-0000-0000-0000-000000002503' where id = '00000000-0000-0000-0000-0000000025d1'$$, 'LT305');

\echo 'accepting opens the usage record with origin and destination'
do $$
begin
  assert exists (select 1 from vehicle_usage u
    where u.trip_id = '00000000-0000-0000-0000-0000000025d1'
      and u.request_id = '00000000-0000-0000-0000-0000000025b1'
      and u.driver_id = '00000000-0000-0000-0000-000000002502'
      and u.vehicle_id = '00000000-0000-0000-0000-0000000025a3'
      and u.origin_site_id = '00000000-0000-0000-0000-000000002551'
      and u.origin_name = 'Planta' and u.origin_address = 'Origen 1'
      and u.destination_site_id = '00000000-0000-0000-0000-000000002552'
      and u.destination_name = 'Obra' and u.destination_address = 'Destino 2'
      and u.started_at is not null and u.ended_at is null and u.outcome is null), 'FAIL: opened usage';
  assert not exists (select 1 from vehicle_usage where trip_id = '00000000-0000-0000-0000-0000000025d3'),
    'FAIL: a scheduled trip is not a use';
end $$;

\echo 'later edits do not rewrite the history'
update sites set name = 'Otra', address = 'Otra 9' where id = '00000000-0000-0000-0000-000000002552';
update transport_requests set destination_address = 'Cambiada' where id = '00000000-0000-0000-0000-0000000025b1';
do $$
begin
  assert (select destination_name = 'Obra' and destination_address = 'Destino 2' from vehicle_usage
    where trip_id = '00000000-0000-0000-0000-0000000025d1'), 'FAIL: destination was rewritten';
end $$;

\echo 'finishing closes the use and frees driver and vehicle'
insert into evidence (trip_id, stage, kind, storage_path) values
  ('00000000-0000-0000-0000-0000000025d1', 'salida', 'foto', '00000000-0000-0000-0000-0000000025d1/salida/1.jpg'),
  ('00000000-0000-0000-0000-0000000025d1', 'salida', 'foto', '00000000-0000-0000-0000-0000000025d1/salida/2.jpg'),
  ('00000000-0000-0000-0000-0000000025d1', 'salida', 'foto', '00000000-0000-0000-0000-0000000025d1/salida/3.jpg'),
  ('00000000-0000-0000-0000-0000000025d1', 'salida', 'foto', '00000000-0000-0000-0000-0000000025d1/salida/4.jpg'),
  ('00000000-0000-0000-0000-0000000025d1', 'salida', 'documento', '00000000-0000-0000-0000-0000000025d1/salida/guia.pdf'),
  ('00000000-0000-0000-0000-0000000025d1', 'salida', 'video', '00000000-0000-0000-0000-0000000025d1/salida/360.mp4');
select pg_temp.move('d1', 'en_origen');
select pg_temp.move('d1', 'en_transito');
select pg_temp.move('d1', 'en_destino');
select pg_temp.refused($$select pg_temp.move('d3', 'aceptado')$$, '23505');
insert into evidence (trip_id, stage, kind, storage_path, signer_name) values
  ('00000000-0000-0000-0000-0000000025d1', 'entrega', 'documento', '00000000-0000-0000-0000-0000000025d1/entrega/1.jpg', 'Firma');
select pg_temp.move('d1', 'entregado');
do $$
begin
  assert (select ended_at is not null and outcome = 'entregado' from vehicle_usage
    where trip_id = '00000000-0000-0000-0000-0000000025d1'), 'FAIL: closed usage';
end $$;
select pg_temp.move('d3', 'aceptado');
select pg_temp.move('d4', 'aceptado');
select pg_temp.move('d1', 'cerrado');

\echo 'a trip that is not delivered also ends the use'
select pg_temp.move('d4', 'en_origen');
insert into trip_exceptions (trip_id, reason, authorized_by, rule) values
  ('00000000-0000-0000-0000-0000000025d4', 'prueba', '00000000-0000-0000-0000-000000002501', 'salida');
select pg_temp.move('d4', 'en_transito');
select pg_temp.move('d4', 'no_entregado');
do $$
begin
  assert (select outcome = 'no_entregado' from vehicle_usage
    where trip_id = '00000000-0000-0000-0000-0000000025d4'), 'FAIL: undelivered usage';
end $$;

\echo 'only a delivered trip can be closed'
select pg_temp.refused($$select pg_temp.move('d4', 'cerrado')$$, 'LT307');
select pg_temp.refused($$select pg_temp.trip('d7', '3', '1', 'cerrado')$$, 'LT307');
select pg_temp.refused($$update trips set status = 'cerrado' where id = '00000000-0000-0000-0000-0000000025d3'$$, 'LT307');
do $$
begin
  assert (select outcome = 'no_entregado' from vehicle_usage
    where trip_id = '00000000-0000-0000-0000-0000000025d4'), 'FAIL: undelivered trip counted as delivered';
  assert (select outcome = 'entregado' from vehicle_usage
    where trip_id = '00000000-0000-0000-0000-0000000025d1'), 'FAIL: closing changed the outcome';
end $$;

\echo 'rotating the vehicle keeps who used it before'
update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-000000002502' and vehicle_id = '00000000-0000-0000-0000-0000000025a3' and unassigned_at is null;
do $$
begin
  assert (select driver_id = '00000000-0000-0000-0000-000000002502' from vehicle_usage
    where trip_id = '00000000-0000-0000-0000-0000000025d1'), 'FAIL: earlier use';
end $$;

\echo 'usage records cannot be rewritten'
select pg_temp.refused($$delete from vehicle_usage$$, 'LT306');
select pg_temp.refused($$update vehicle_usage set ended_at = now() where ended_at is not null$$, 'LT306');
select pg_temp.refused($$update vehicle_usage set destination_address = 'x' where ended_at is null$$, 'LT306');

\echo 'an account with vehicle history cannot be deleted'
select pg_temp.refused($$delete from auth.users where id = '00000000-0000-0000-0000-000000002502'$$, '23503');

\echo 'operations reads everything and manages assignments, but never writes usage'
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000002501","role":"authenticated"}', true);
do $$
begin
  assert (select count(*) from vehicle_usage where request_id = '00000000-0000-0000-0000-0000000025b1') = 3,
    'FAIL: operations reads every use';
  assert (select count(*) from vehicle_usage u join trips t on t.id = u.trip_id
    join transport_requests r on r.id = u.request_id
    join sites s on s.id = u.destination_site_id
    where r.id = '00000000-0000-0000-0000-0000000025b1') = 3, 'FAIL: usage reaches trip, request and destination';
end $$;
insert into driver_vehicle_assignments (driver_id, vehicle_id, assigned_by, assigned_at)
  values ('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-0000000025a4',
          '00000000-0000-0000-0000-000000002502', now() - interval '1 year');
-- A trip made through the API starts pendiente and is assigned afterwards (MVP-29).
insert into trips (id, request_id, client_id) values
  ('00000000-0000-0000-0000-0000000025d5', '00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025c1');
update trips set driver_id = '00000000-0000-0000-0000-000000002502', vehicle_id = '00000000-0000-0000-0000-0000000025a3',
  status = 'asignado' where id = '00000000-0000-0000-0000-0000000025d5';
do $$
begin
  assert (select assigned_by = '00000000-0000-0000-0000-000000002501' from driver_vehicle_assignments
    where driver_id = '00000000-0000-0000-0000-000000002502' and vehicle_id = '00000000-0000-0000-0000-0000000025a3'
      and unassigned_at is null), 'FAIL: the server names who assigned';
  assert (select assigned_by = '00000000-0000-0000-0000-000000002501' and assigned_at > now() - interval '1 day'
    from driver_vehicle_assignments
    where driver_id = '00000000-0000-0000-0000-000000002503' and vehicle_id = '00000000-0000-0000-0000-0000000025a4'),
    'FAIL: the server ignores a forged author and date';
end $$;
select pg_temp.refused($$insert into vehicle_usage (trip_id, request_id, driver_id, vehicle_id) values
  ('00000000-0000-0000-0000-0000000025d5', '00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-0000000025a3')$$, '42501');
select pg_temp.refused($$update vehicle_usage set ended_at = now()$$, '42501');
select pg_temp.refused($$delete from vehicle_usage$$, '42501');
select pg_temp.refused($$delete from driver_vehicle_assignments$$, '42501');

\echo 'a driver reads only their own assignments, uses and vehicles'
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000002503","role":"authenticated"}', true);
do $$
begin
  assert (select count(*) from vehicle_usage) = 1, 'FAIL: driver B reads its use only';
  assert not exists (select 1 from driver_vehicle_assignments
    where driver_id <> '00000000-0000-0000-0000-000000002503'), 'FAIL: driver reads foreign assignments';
  assert (select count(*) from vehicles) = (select count(distinct vehicle_id) from driver_vehicle_assignments
    where unassigned_at is null), 'FAIL: driver reads exactly its current vehicles';
end $$;
select pg_temp.refused($$insert into driver_vehicle_assignments (driver_id, vehicle_id)
  values ('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-0000000025a1')$$, '42501');

\echo 'a removed vehicle is no longer visible to the driver'
reset role;
select set_config('request.jwt.claims', '', true);
update trips set status = 'cancelado' where id = '00000000-0000-0000-0000-0000000025d2';
update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-000000002503' and vehicle_id = '00000000-0000-0000-0000-0000000025a2' and unassigned_at is null;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000002503","role":"authenticated"}', true);
do $$
begin
  assert not exists (select 1 from vehicles where id = '00000000-0000-0000-0000-0000000025a2'),
    'FAIL: driver still reads a removed vehicle';
end $$;

\echo 'a client reads neither'
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000002504","role":"authenticated"}', true);
do $$
begin
  assert (select count(*) from vehicle_usage) = 0, 'FAIL: client reads usage';
  assert (select count(*) from driver_vehicle_assignments) = 0, 'FAIL: client reads assignments';
end $$;

\echo 'operations closes an assignment through row level security and a driver cannot (MVP-32)'
reset role;
insert into vehicles (id, plate) values ('00000000-0000-0000-0000-0000000025a9', 'RLS-CLOSE');
insert into driver_vehicle_assignments (driver_id, vehicle_id)
  values ('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-0000000025a9');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000002503","role":"authenticated"}', true);
do $$
declare closed int;
begin
  with u as (
    update driver_vehicle_assignments set unassigned_at = now()
    where vehicle_id = '00000000-0000-0000-0000-0000000025a9' returning 1)
  select count(*) into closed from u;
  assert closed = 0, 'FAIL: a driver closed an assignment';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000002501","role":"authenticated"}', true);
do $$
declare closed int;
begin
  with u as (
    update driver_vehicle_assignments set unassigned_at = now()
    where driver_id = '00000000-0000-0000-0000-000000002503'
      and vehicle_id = '00000000-0000-0000-0000-0000000025a9' and unassigned_at is null returning 1)
  select count(*) into closed from u;
  assert closed = 1, 'FAIL: operations did not close the assignment';
  assert (select unassigned_by = '00000000-0000-0000-0000-000000002501' and unassigned_at > now() - interval '1 day'
    from driver_vehicle_assignments where vehicle_id = '00000000-0000-0000-0000-0000000025a9'),
    'FAIL: the server names who removed the vehicle';
end $$;

reset role;
set local role anon;
select pg_temp.refused($$select 1 from vehicle_usage$$, '42501');
select pg_temp.refused($$select 1 from driver_vehicle_assignments$$, '42501');
reset role;

\echo 'ALL VEHICLE USAGE CHECKS PASSED'
rollback;
