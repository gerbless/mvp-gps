-- Walkthrough of MVP-24 on the local database. Runs in a transaction that is rolled back.
\set ON_ERROR_ROLLBACK on
\pset pager off
\pset border 1
begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000f001'), ('00000000-0000-0000-0000-00000000f002'), ('00000000-0000-0000-0000-00000000f003');
insert into clients (id, name) values ('00000000-0000-0000-0000-00000000fc01', 'Demo Org');
insert into profiles (id, full_name, phone, role) values
  ('00000000-0000-0000-0000-00000000f001', 'Operaciones Demo', null, 'operaciones'),
  ('00000000-0000-0000-0000-00000000f002', 'Ana', '+56911110001', 'conductor'),
  ('00000000-0000-0000-0000-00000000f003', 'Beto', '+56911110002', 'conductor');
insert into drivers (id) values ('00000000-0000-0000-0000-00000000f002'), ('00000000-0000-0000-0000-00000000f003');
insert into vehicles (id, plate) values
  ('00000000-0000-0000-0000-00000000fa01', 'AB-123'), ('00000000-0000-0000-0000-00000000fa02', 'CD-456'),
  ('00000000-0000-0000-0000-00000000fa03', 'EF-789');
insert into sites (id, client_id, name, address) values
  ('00000000-0000-0000-0000-00000000f551', '00000000-0000-0000-0000-00000000fc01', 'Bodega Central', 'Av. Origen 100'),
  ('00000000-0000-0000-0000-00000000f552', '00000000-0000-0000-0000-00000000fc01', 'Obra Norte', 'Camino Destino 2');
insert into transport_requests (id, client_id, created_by, origin_site_id, destination_site_id, pickup_at, cargo_description)
values ('00000000-0000-0000-0000-00000000fb01', '00000000-0000-0000-0000-00000000fc01', '00000000-0000-0000-0000-00000000f001',
        '00000000-0000-0000-0000-00000000f551', '00000000-0000-0000-0000-00000000f552', now(), 'Cemento');

\echo
\echo '== 1. Ana holds two vehicles and shares one with Beto'
insert into driver_vehicle_assignments (driver_id, vehicle_id) values
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-00000000fa01'),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-00000000fa02'),
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-00000000fa01');
select p.full_name as driver, v.plate, a.source from driver_vehicle_assignments a
  join profiles p on p.id = a.driver_id join vehicles v on v.id = a.vehicle_id
  where a.unassigned_at is null order by 1, 2;

\echo
\echo '== 2. A trip for Ana with a vehicle she does not hold (EF-789) assigns it to her'
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-00000000fd01', '00000000-0000-0000-0000-00000000fb01', '00000000-0000-0000-0000-00000000fc01',
   '00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-00000000fa03', 'asignado');
select v.plate, a.source from driver_vehicle_assignments a join vehicles v on v.id = a.vehicle_id
  where a.driver_id = '00000000-0000-0000-0000-00000000f002' and a.unassigned_at is null order by 1;

\echo
\echo '== 3. A second trip is scheduled; only one can be accepted at a time'
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-00000000fd02', '00000000-0000-0000-0000-00000000fb01', '00000000-0000-0000-0000-00000000fc01',
   '00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-00000000fa01', 'asignado');
update trips set status = 'aceptado' where id = '00000000-0000-0000-0000-00000000fd01';
\echo '-- accepting the second one must fail:'
update trips set status = 'aceptado' where id = '00000000-0000-0000-0000-00000000fd02';

\echo
\echo '== 4. The vehicle of an accepted trip cannot be swapped, nor its assignment removed'
update trips set vehicle_id = '00000000-0000-0000-0000-00000000fa02' where id = '00000000-0000-0000-0000-00000000fd01';
update driver_vehicle_assignments set unassigned_at = now()
  where driver_id = '00000000-0000-0000-0000-00000000f002' and vehicle_id = '00000000-0000-0000-0000-00000000fa03' and unassigned_at is null;

\echo
\echo '== 5. Deliver the first trip; the use is closed and the second trip can start'
update trips set status = 'en_origen' where id = '00000000-0000-0000-0000-00000000fd01';
insert into evidence (trip_id, stage, kind, storage_path)
  values ('00000000-0000-0000-0000-00000000fd01', 'salida', 'foto', 'demo/salida.jpg');
update trips set status = 'en_transito' where id = '00000000-0000-0000-0000-00000000fd01';
update trips set status = 'en_destino' where id = '00000000-0000-0000-0000-00000000fd01';
insert into evidence (trip_id, stage, kind, storage_path, signer_name)
  values ('00000000-0000-0000-0000-00000000fd01', 'entrega', 'documento', 'demo/entrega.jpg', 'Recibe Demo');
update trips set status = 'entregado' where id = '00000000-0000-0000-0000-00000000fd01';
update trips set status = 'aceptado' where id = '00000000-0000-0000-0000-00000000fd02';

\echo
\echo '== 6. History: who used which vehicle, when, and where to'
select p.full_name as driver, v.plate, u.origin_name, u.destination_name, u.destination_address,
       u.started_at is not null as started, u.ended_at is not null as ended, u.outcome
from vehicle_usage u join profiles p on p.id = u.driver_id join vehicles v on v.id = u.vehicle_id
order by u.started_at, 1;

\echo
\echo '== 7. Editing the site later does not rewrite the history'
update sites set name = 'Obra Norte (renombrada)', address = 'Otra calle 9' where id = '00000000-0000-0000-0000-00000000f552';
select destination_name, destination_address from vehicle_usage where trip_id = '00000000-0000-0000-0000-00000000fd01';

\echo
\echo '== 8. A trip that was not delivered can never be closed as delivered'
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('00000000-0000-0000-0000-00000000fd03', '00000000-0000-0000-0000-00000000fb01', '00000000-0000-0000-0000-00000000fc01',
   '00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-00000000fa02', 'asignado');
update trips set status = 'aceptado' where id = '00000000-0000-0000-0000-00000000fd03';
update trips set status = 'en_origen' where id = '00000000-0000-0000-0000-00000000fd03';
insert into evidence (trip_id, stage, kind, storage_path)
  values ('00000000-0000-0000-0000-00000000fd03', 'salida', 'foto', 'demo/salida3.jpg');
update trips set status = 'en_transito' where id = '00000000-0000-0000-0000-00000000fd03';
update trips set status = 'no_entregado' where id = '00000000-0000-0000-0000-00000000fd03';
\echo '-- closing it must fail:'
update trips set status = 'cerrado' where id = '00000000-0000-0000-0000-00000000fd03';
select outcome from vehicle_usage where trip_id = '00000000-0000-0000-0000-00000000fd03';

\echo
\echo '== 9. The history cannot be edited or erased'
delete from vehicle_usage;
update vehicle_usage set destination_address = 'x';
delete from driver_vehicle_assignments;

rollback;
