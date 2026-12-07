#!/usr/bin/env bash
# Applies the MVP-38 migration over data created before it (MVP-38). It works on its own clone of
# the database as it was before the migration (MVP-73) and leaves the local database untouched.
# Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
before="20261207020000"

source supabase/tests/lib/clone.sh
clone_init "trip_transitions" "$before"

sql() {
  clone_sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000040$1"
}

# Trips: d1 pending, d2 assigned, d3 cancelled by the owner, all with their events.
old_database() {
  clone_fresh
  sql <<SQL
insert into auth.users (id) values ('$(id 01)'), ('$(id 02)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000019-2');
insert into profiles (id, full_name, phone, role) values
  ('$(id 01)', 'Ops', null, 'operaciones'),
  ('$(id 02)', 'Driver', '+56911110040', 'conductor');
insert into drivers (id) values ('$(id 02)');
insert into vehicles (id, plate) values ('$(id a1)', 'UPG401');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('$(id d1)', '$(id b1)', '$(id c1)', null, null, 'pendiente'),
  ('$(id d2)', '$(id b1)', '$(id c1)', '$(id 02)', '$(id a1)', 'pendiente'),
  ('$(id d3)', '$(id b1)', '$(id c1)', null, null, 'pendiente');
update trips set status = 'asignado' where id = '$(id d2)';
update trips set status = 'cancelado' where id = '$(id d3)';
SQL
}

upgrade() {
  clone_migrate
}

history_query="select string_agg(trip_id || ':' || coalesce(from_status::text, '-') || '>' || to_status, ',' order by trip_id, created_at, id) from trip_events;"

old_database
events_before="$(echo "$history_query" | sql)"
upgrade > /dev/null || fail "upgrade over legacy data"

[ "$(echo "$history_query" | sql)" = "$events_before" ] || fail "the legacy history changed"
[ "$(echo "select count(*) from trip_events where reason is not null;" | sql)" = "0" ] || fail "a legacy event got a reason"
[ "$(echo "select count(*) from trips;" | sql)" = "3" ] || fail "legacy trips lost"

# The legacy trips follow the new rules.
as_ops="set local role authenticated; set local request.jwt.claims = '{\"sub\":\"$(id 01)\",\"role\":\"authenticated\"}';"
as_driver="set local role authenticated; set local request.jwt.claims = '{\"sub\":\"$(id 02)\",\"role\":\"authenticated\"}';"
echo "begin; $as_ops select transition_trip('$(id d1)', 'cancelado', null); commit;" | sql 2>/dev/null \
  && fail "a cancellation without a reason was accepted after the upgrade"
echo "begin; $as_ops select transition_trip('$(id d1)', 'cancelado', 'Cliente desistió'); commit;" | sql > /dev/null \
  || fail "operations could not cancel a legacy pending trip"
[ "$(echo "select reason from trip_events where trip_id = '$(id d1)' and to_status = 'cancelado';" | sql)" = "Cliente desistió" ] \
  || fail "the cancellation did not keep its reason"
echo "begin; $as_ops select transition_trip('$(id d2)', 'aceptado', null); commit;" | sql 2>/dev/null \
  && fail "operations accepted for the driver after the upgrade"
echo "begin; $as_driver select transition_trip('$(id d2)', 'aceptado', null); commit;" | sql > /dev/null \
  || fail "the driver could not accept a legacy assigned trip"
[ "$(echo "select status from trips where id = '$(id d2)';" | sql)" = "aceptado" ] || fail "the trip is not accepted"
echo "update trips set status = 'pendiente' where id = '$(id d3)';" | sql 2>/dev/null \
  && fail "a cancelled trip came back after the upgrade"

echo "ALL TRIP TRANSITIONS UPGRADE CHECKS PASSED"
