#!/usr/bin/env bash
# Applies the MVP-37 migration over requests approved before it (MVP-37). It works on its own clone
# of the database as it was before the migration (MVP-73) and leaves the local database untouched.
# Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
before="20261207010000"

source supabase/tests/lib/clone.sh
clone_init "create_trip" "$before"

sql() {
  clone_sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000047$1"
}

clone_fresh
sql <<SQL
insert into auth.users (id) values ('$(id 01)');
insert into clients (id, name, rut) values
  ('$(id c1)', 'Legacy client', '70000019-2'),
  ('$(id c2)', 'Other legacy client', '70000020-6');
insert into profiles (id, full_name, phone, role, client_id)
  values ('$(id 01)', 'Legacy person', null, 'cliente', '$(id c1)');
insert into transport_requests (id, client_id, created_by, origin_address, destination_address, pickup_at, cargo_description, status, reject_reason)
  values ('$(id b1)', '$(id c1)', '$(id 01)', 'Calle 1', 'Calle 2', '2026-12-20 12:00+00', 'Cemento', 'enviada', null),
         ('$(id b2)', '$(id c1)', '$(id 01)', 'Calle 3', 'Calle 4', '2026-12-21 12:00+00', 'Fierro', 'aprobada', null),
         ('$(id b3)', '$(id c1)', '$(id 01)', 'Calle 5', 'Calle 6', '2026-12-22 12:00+00', 'Arena', 'rechazada', 'Sin camiones'),
         ('$(id b4)', '$(id c1)', '$(id 01)', 'Calle 7', 'Calle 8', '2026-12-23 12:00+00', 'Grava', 'aprobada', null),
         ('$(id b5)', '$(id c1)', '$(id 01)', 'Calle 9', 'Calle 0', '2026-12-24 12:00+00', 'Ripio', 'completada', null),
         ('$(id b6)', '$(id c2)', '$(id 01)', 'Calle 2', 'Calle 3', '2026-12-25 12:00+00', 'Ladrillos', 'aprobada', null);
-- b4 already has a trip made by hand before the migration: it must not get a second one.
insert into trips (request_id, client_id, code) values ('$(id b4)', '$(id c1)', 'V-LEGACY');
SQL

# A fingerprint of the requests and of the trip that already existed, before and after.
requests="select md5(string_agg(row(id, client_id, created_by, origin_address, destination_address, pickup_at,
  cargo_description, status, reject_reason, created_at, creation_key, decided_by, decided_at)::text, '|' order by id))
  from transport_requests;"
legacy_trip="select md5(row(id, request_id, client_id, code, status, driver_id, vehicle_id, created_at, creation_key)::text)
  from trips where code = 'V-LEGACY';"
requests_before="$(echo "$requests" | sql)"
trip_before="$(echo "$legacy_trip" | sql)"
clone_migrate > /dev/null || fail "upgrade over requests in every state"

[ -n "$requests_before" ] && [ "$requests_before" = "$(echo "$requests" | sql)" ] || fail "an existing request changed"
[ -n "$trip_before" ] && [ "$trip_before" = "$(echo "$legacy_trip" | sql)" ] || fail "the trip that existed changed"

[ "$(echo "select count(*) from trips;" | sql)" = "3" ] || fail "the migration did not leave exactly three trips"
[ "$(echo "select count(*) from trips where request_id = '$(id b4)';" | sql)" = "1" ] \
  || fail "a request that had a trip got another"
[ "$(echo "select status::text || ',' || client_id || ',' || creation_key || ',' || (code ~ '^V-[0-9]{4,}$') from trips where request_id = '$(id b2)';" | sql)" \
    = "pendiente,$(id c1),$(id b2),true" ] \
  || fail "the approved request did not get a pending trip of its client"
[ "$(echo "select count(*) from trips where request_id in ('$(id b1)', '$(id b3)', '$(id b5)');" | sql)" = "0" ] \
  || fail "a request that is not approved got a trip"

[ "$(echo "select count(*) from trips t join transport_requests r on r.id = t.request_id where t.client_id <> r.client_id;" | sql)" = "0" ] \
  || fail "a trip has a client other than the one of its request"
[ "$(echo "select client_id from trips where request_id = '$(id b6)';" | sql)" = "$(id c2)" ] \
  || fail "the trip of the other client is not for that client"

# Applying the same filling again changes nothing.
clone_sql <<SQL
insert into trips (request_id, client_id, creation_key)
select r.id, r.client_id, r.id::text from transport_requests r
where r.status = 'aprobada' and not exists (select 1 from trips t where t.request_id = r.id)
on conflict (creation_key) where creation_key is not null do nothing;
SQL
[ "$(echo "select count(*) from trips;" | sql)" = "3" ] || fail "filling twice made another trip"

# A request sent before the migration is approved with its trip after it.
ops="$(id 02)"
echo "insert into auth.users (id) values ('$ops');
  insert into profiles (id, full_name, phone, role, client_id) values ('$ops', 'Legacy ops', null, 'operaciones', null);" | sql \
  || fail "could not add an operations person"
approved="$(echo "begin;
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$ops\",\"role\":\"authenticated\"}';
select decide_transport_request('$(id b1)', 'aprobada', null);
commit;" | sql 2>&1 | tail -1)"
[ "$approved" = "aprobada" ] || fail "a request sent before the migration could not be approved: $approved"
[ "$(echo "select count(*) from trips where request_id = '$(id b1)' and status = 'pendiente';" | sql)" = "1" ] \
  || fail "approving after the migration did not make the trip"

echo "ALL CREATE TRIP UPGRADE CHECKS PASSED"
