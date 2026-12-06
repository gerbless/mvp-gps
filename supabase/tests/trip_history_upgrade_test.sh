#!/usr/bin/env bash
# Applies the MVP-25 migration over data created before it (MVP-25). It resets the local
# database several times and leaves it freshly reset. Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
cli="node_modules/.bin/supabase"
before="20261206011000"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000029$1"
}

seed() {
  sql <<SQL
insert into auth.users (id) values ('$(id 01)'), ('$(id 02)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000014-1');
insert into profiles (id, full_name, phone, role) values
  ('$(id 01)', 'Ops', null, 'operaciones'), ('$(id 02)', 'Driver', '+56900000009', 'conductor');
insert into vehicles (id, plate) values ('$(id a1)', 'UPG001'), ('$(id a2)', 'UPG002'), ('$(id a3)', 'UPG003');
insert into drivers (id) values ('$(id 02)');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
SQL
}

trip() {
  echo "insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
    ('$(id "$1")', '$(id b1)', '$(id c1)', '$(id 02)', '$(id "$2")', '$3');" | sql
}

old_database() {
  "$cli" db reset --version "$before" > /dev/null 2>&1 || fail "reset to $before"
  seed
}

upgrade() {
  "$cli" migration up --local 2>&1
}

chain() {
  echo "select coalesce(string_agg(coalesce(from_status::text, '-') || '>' || to_status::text, ' ' order by created_at, id), '')
        from trip_events where trip_id = '$(id "$1")';" | sql
}

# Trips that exist without events start their history at their current status.
old_database
trip d1 a1 asignado
trip d2 a2 pendiente
trip d3 a3 entregado
upgrade > /dev/null || fail "upgrade over existing trips"
[ "$(chain d1)" = "->asignado" ] || fail "initial event of d1: $(chain d1)"
[ "$(chain d2)" = "->pendiente" ] || fail "initial event of d2: $(chain d2)"
[ "$(chain d3)" = "->entregado" ] || fail "initial event of d3: $(chain d3)"
open="$(echo "select string_agg(right(trip_id::text, 2), ',' order by trip_id) from trip_assignments where released_at is null;" | sql)"
[ "$open" = "d1" ] || fail "open assignments after the upgrade: $open"
echo "update trips set status = 'aceptado' where id = '$(id d1)';" | sql || fail "transition after the upgrade"
[ "$(chain d1)" = "->asignado asignado>aceptado" ] || fail "chain of d1: $(chain d1)"

# A trip whose last event lags its status gets one event that closes the gap.
old_database
trip d1 a1 asignado
echo "insert into trip_events (trip_id, from_status, to_status) values ('$(id d1)', null, 'pendiente');" | sql
upgrade > /dev/null || fail "upgrade over a stale history"
[ "$(chain d1)" = "->pendiente pendiente>asignado" ] || fail "bridge of d1: $(chain d1)"
echo "update trips set status = 'aceptado' where id = '$(id d1)';" | sql || fail "transition over a bridged history"

# Data that breaks the new rules stops the migration and changes nothing.
old_database
echo "update transport_requests set status = 'rechazada' where id = '$(id b1)';" | sql
output="$(upgrade || true)"
echo "$output" | grep -q "rejected requests exist without a reason" || fail "rejected request without reason was not refused"
[ "$(echo "select to_regclass('trip_assignments') is null;" | sql)" = "t" ] || fail "the refused migration left a table behind"

old_database
echo "insert into request_contacts (request_id, role, name, phone) values ('$(id b1)', 'aviso', ' ', '+56911112222');" | sql
output="$(upgrade || true)"
echo "$output" | grep -q "request contacts exist without a name or a phone" || fail "blank contact was not refused"

"$cli" db reset > /dev/null 2>&1 || fail "final reset"
echo "ALL TRIP HISTORY UPGRADE CHECKS PASSED"
