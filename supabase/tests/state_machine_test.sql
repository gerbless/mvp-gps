\set ON_ERROR_STOP off
-- Setup correcto: auth.user -> profile (operaciones) -> client -> request -> trip
insert into auth.users (id) values ('33333333-3333-3333-3333-333333333333');
insert into clients (id, name) values ('11111111-1111-1111-1111-111111111111','Besalco');
insert into profiles (id, full_name, role) values
  ('33333333-3333-3333-3333-333333333333','Op Uno','operaciones');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description, status)
values ('22222222-2222-2222-2222-222222222222',
        '11111111-1111-1111-1111-111111111111',
        '33333333-3333-3333-3333-333333333333',
        now(), 'Carga de prueba', 'aprobada');

\echo ''
\echo '=== TEST 1: codigo de viaje autogenerado (espera V-0001) ==='
insert into trips (id, request_id, client_id)
values ('aaaaaaaa-0000-0000-0000-000000000001',
        '22222222-2222-2222-2222-222222222222',
        '11111111-1111-1111-1111-111111111111');
select code, status from trips where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 2: transicion invalida pendiente -> entregado (espera ERROR) ==='
update trips set status='entregado' where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 3: pendiente->asignado->aceptado->en_origen (espera en_origen) ==='
update trips set status='asignado'  where id='aaaaaaaa-0000-0000-0000-000000000001';
update trips set status='aceptado'  where id='aaaaaaaa-0000-0000-0000-000000000001';
update trips set status='en_origen' where id='aaaaaaaa-0000-0000-0000-000000000001';
select status from trips where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 4: en_origen -> en_transito SIN evidencia (espera ERROR) ==='
update trips set status='en_transito' where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 5: con evidencia de salida, en_transito y en_destino (espera en_destino) ==='
insert into evidence (trip_id, stage, kind, storage_path)
values ('aaaaaaaa-0000-0000-0000-000000000001','salida','foto','aaaaaaaa-0000-0000-0000-000000000001/salida/1.jpg');
update trips set status='en_transito' where id='aaaaaaaa-0000-0000-0000-000000000001';
update trips set status='en_destino'  where id='aaaaaaaa-0000-0000-0000-000000000001';
select status from trips where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 6: en_destino -> entregado SIN documento (espera ERROR) ==='
update trips set status='entregado' where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 7: con documento firmado, entregado y cerrado (espera cerrado) ==='
insert into evidence (trip_id, stage, kind, storage_path, signer_name)
values ('aaaaaaaa-0000-0000-0000-000000000001','entrega','documento','aaaaaaaa-0000-0000-0000-000000000001/entrega/doc.jpg','Juan Perez');
update trips set status='entregado' where id='aaaaaaaa-0000-0000-0000-000000000001';
update trips set status='cerrado'   where id='aaaaaaaa-0000-0000-0000-000000000001';
select status from trips where id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 8: evidencia append-only UPDATE (espera ERROR) ==='
update evidence set signer_name='otro' where trip_id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 9: evidencia append-only DELETE (espera ERROR) ==='
delete from evidence where trip_id='aaaaaaaa-0000-0000-0000-000000000001';

\echo ''
\echo '=== TEST 10: segundo viaje incrementa el codigo (espera V-0001 y V-0002) ==='
insert into trips (request_id, client_id)
values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111');
select code from trips order by code;
