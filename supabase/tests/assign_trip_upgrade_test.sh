#!/usr/bin/env bash
# Applies the MVP-39 migration over data created before it (MVP-39). It works on its own clone of
# the database as it was before the migration (MVP-73) and leaves the local database untouched.
# Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
before="20261207030000"

source supabase/tests/lib/clone.sh
clone_init "assign_trip" "$before"

sql() {
  clone_sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000043$1"
}

# Trips: d1 assigned with a vehicle that is later deactivated, d2 pending, d3 assigned and untouched.
old_database() {
  clone_fresh
  sql <<SQL
insert into auth.users (id) values ('$(id 01)'), ('$(id 02)'), ('$(id 03)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000023-0');
insert into profiles (id, full_name, phone, role) values
  ('$(id 01)', 'Ops', null, 'operaciones'),
  ('$(id 02)', 'Driver', '+56911110043', 'conductor'),
  ('$(id 03)', 'Driver two', '+56911120043', 'conductor');
insert into drivers (id) values ('$(id 02)'), ('$(id 03)');
insert into vehicles (id, plate) values ('$(id a1)', 'UPG431'), ('$(id a2)', 'UPG432'), ('$(id a3)', 'UPG433');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
insert into trips (id, request_id, client_id) values
  ('$(id d1)', '$(id b1)', '$(id c1)'),
  ('$(id d2)', '$(id b1)', '$(id c1)'),
  ('$(id d3)', '$(id b1)', '$(id c1)');
update trips set driver_id = '$(id 02)', vehicle_id = '$(id a1)', status = 'asignado' where id = '$(id d1)';
update trips set driver_id = '$(id 03)', vehicle_id = '$(id a3)', status = 'asignado' where id = '$(id d3)';
update vehicles set active = false where id = '$(id a1)';
SQL
}

upgrade() {
  clone_migrate
}

old_database
upgrade > /dev/null || fail "upgrade over legacy data"

[ "$(echo "select count(*) from trips;" | sql)" = "3" ] || fail "legacy trips lost"
[ "$(echo "select count(*) from trip_assignments where released_at is null;" | sql)" = "2" ] || fail "legacy assignments changed"

# A trip whose vehicle went inactive keeps its course while its pair does not change.
echo "update trips set status = 'cancelado' where id = '$(id d1)';" | sql \
  || fail "a legacy trip with an inactive vehicle could not be cancelled"

# The new rules apply to the legacy trips.
as_ops="set local role authenticated; set local request.jwt.claims = '{\"sub\":\"$(id 01)\",\"role\":\"authenticated\"}';"
echo "begin; $as_ops select assign_trip('$(id d2)', '$(id 02)', '$(id a1)'); commit;" | sql 2>/dev/null \
  && fail "an inactive vehicle was assigned after the upgrade"
[ "$(echo "select status from trips where id = '$(id d2)';" | sql)" = "pendiente" ] || fail "a refused assignment changed the trip"
echo "begin; $as_ops select assign_trip('$(id d2)', '$(id 02)', '$(id a2)'); commit;" | sql > /dev/null \
  || fail "operations could not assign a legacy pending trip"
[ "$(echo "select status from trips where id = '$(id d2)';" | sql)" = "asignado" ] || fail "the trip is not assigned"
echo "begin; $as_ops select assign_trip('$(id d3)', '$(id 02)', '$(id a2)'); commit;" | sql > /dev/null \
  || fail "operations could not reassign a legacy assigned trip"
[ "$(echo "select count(*) from trip_assignments where trip_id = '$(id d3)';" | sql)" = "2" ] || fail "reassigning lost the history"

echo "ALL ASSIGN TRIP UPGRADE CHECKS PASSED"
