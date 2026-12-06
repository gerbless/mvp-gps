#!/usr/bin/env bash
# Applies the MVP-29 migration over data created before it (MVP-29). It resets the local
# database several times and leaves it freshly reset. Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
cli="node_modules/.bin/supabase"
before="20261206050000"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000039$1"
}

# Trips: d1 delivered, d2 in transit, d3 pending.
old_database() {
  "$cli" db reset --version "$before" > /dev/null 2>&1 || fail "reset to $before"
  sql <<SQL
insert into auth.users (id) values ('$(id 01)'), ('$(id 02)'), ('$(id 03)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000016-8');
insert into profiles (id, full_name, phone, role) values
  ('$(id 01)', 'Ops', null, 'operaciones'),
  ('$(id 02)', 'Driver', '+56911110039', 'conductor'),
  ('$(id 03)', 'Driver two', '+56911120039', 'conductor');
insert into drivers (id) values ('$(id 02)'), ('$(id 03)');
insert into vehicles (id, plate) values ('$(id a1)', 'UPG001'), ('$(id a2)', 'UPG002');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('$(id d1)', '$(id b1)', '$(id c1)', '$(id 02)', '$(id a1)', 'entregado'),
  ('$(id d2)', '$(id b1)', '$(id c1)', '$(id 03)', '$(id a2)', 'en_transito'),
  ('$(id d3)', '$(id b1)', '$(id c1)', null, null, 'pendiente');
SQL
}

upgrade() {
  "$cli" migration up --local 2>&1
}

# Clean legacy rows survive the upgrade and then follow the new rules.
old_database
upgrade > /dev/null || fail "upgrade over clean legacy data"
[ "$(echo "select count(*) from trips;" | sql)" = "3" ] || fail "legacy trips lost"
[ "$(echo "select count(*) from trips where creation_key is null;" | sql)" = "3" ] || fail "legacy trips got a creation key"
[ "$(echo "select to_regprocedure('trip_has_exception(uuid)') is null;" | sql)" = "t" ] \
  || fail "the one-argument exception lookup survived"
echo "insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$(id d2)', 'Legacy fix', '$(id 01)', 'salida');" | sql \
  || fail "a valid exception was refused after the upgrade"
echo "insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$(id d2)', '  ', '$(id 01)', 'salida');" | sql 2>/dev/null \
  && fail "a blank exception reason was accepted after the upgrade"
echo "update trips set creation_key = 'late' where id = '$(id d3)';" | sql \
  || fail "a legacy trip could not receive a creation key"
echo "update trips set status = 'en_transito' where id = '$(id d3)';" | sql 2>/dev/null \
  && fail "a legacy pending trip skipped to en_transito"
[ "$(echo "select status from trips where id = '$(id d3)';" | sql)" = "pendiente" ] || fail "a refused change altered a legacy trip"
echo "select 1 from (select departure_evidence_complete('$(id d2)') as ok) x where not ok;" | sql | grep -q 1 \
  || fail "a legacy trip without evidence counted as complete"

# An existing exception names no rule, so the migration stops and changes nothing.
old_database
echo "insert into trip_exceptions (trip_id, reason, authorized_by) values ('$(id d2)', 'Legacy', '$(id 01)');" | sql \
  || fail "could not create the legacy exception"
output="$(upgrade || true)"
echo "$output" | grep -q "trip_exceptions has rows" || fail "an exception without a rule did not stop the migration"
[ "$(echo "select to_regproc('guard_trip_creation') is null and to_regproc('departure_evidence_complete') is null and to_regprocedure('trip_has_exception(uuid)') is not null;" | sql)" = "t" ] \
  || fail "the refused migration left objects behind"
[ "$(echo "select count(*) from information_schema.columns where table_name = 'trips' and column_name = 'creation_key';" | sql)" = "0" ] \
  || fail "the refused migration added the creation key"

"$cli" db reset > /dev/null 2>&1 || fail "final reset"
echo "ALL TRIP RULES UPGRADE CHECKS PASSED"
