#!/usr/bin/env bash
# Applies the MVP-27 migration over data created before it (MVP-27). It resets the local
# database several times and leaves it freshly reset. Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
cli="node_modules/.bin/supabase"
before="20261206030000"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000037$1"
}

# Trips: d1 delivered, d2 delivered, d3 pending.
old_database() {
  "$cli" db reset --version "$before" > /dev/null 2>&1 || fail "reset to $before"
  sql <<SQL
insert into auth.users (id) values ('$(id 01)'), ('$(id 02)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000023-0');
insert into profiles (id, full_name, phone, role) values
  ('$(id 01)', 'Ops', null, 'operaciones'),
  ('$(id 02)', 'Driver', '+56911110037', 'conductor');
insert into drivers (id) values ('$(id 02)');
insert into vehicles (id, plate) values ('$(id a1)', 'UPG001');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values
  ('$(id d1)', '$(id b1)', '$(id c1)', '$(id 02)', '$(id a1)', 'entregado'),
  ('$(id d2)', '$(id b1)', '$(id c1)', '$(id 02)', '$(id a1)', 'entregado'),
  ('$(id d3)', '$(id b1)', '$(id c1)', null, null, 'pendiente');
SQL
}

upgrade() {
  "$cli" migration up --local 2>&1
}

# refused <statement> <expected message>: the old database holds data the migration must stop on.
refused() {
  old_database
  echo "$1" | sql || fail "could not create the legacy data: $1"
  output="$(upgrade || true)"
  echo "$output" | grep -q "$2" || fail "not refused ($2): $1"
  [ "$(echo "select to_regproc('guard_warehouse_entry') is null and to_regclass('warehouse_entries_trip_once') is null;" | sql)" = "t" ] \
    || fail "the refused migration left objects behind ($2)"
}

# Clean legacy rows survive the upgrade and then follow the new rules.
old_database
sql <<SQL
insert into warehouse_entries (id, source, trip_id, owner_name, status) values
  ('$(id e1)', 'tercero', null, 'Legacy Dispatched', 'despachado'),
  ('$(id e2)', 'viaje', '$(id d1)', 'Legacy Stock', 'en_stock'),
  ('$(id e3)', 'tercero', null, 'Legacy Resolved', 'resuelto');
insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e1)', '$(id d3)');
insert into warehouse_entry_events (entry_id, type) values ('$(id e1)', 'ingreso');
SQL
upgrade > /dev/null || fail "upgrade over clean legacy data"
[ "$(echo "select count(*) from warehouse_entries;" | sql)" = "3" ] || fail "legacy entries lost"
[ "$(echo "select count(*) from warehouse_entry_events;" | sql)" = "1" ] || fail "legacy events changed"
echo "insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e1)', '$(id d3)');" | sql 2>/dev/null \
  && fail "a legacy dispatched load was dispatched again"
echo "insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e3)', '$(id d3)');" | sql 2>/dev/null \
  && fail "a legacy resolved load was dispatched"
echo "insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e2)', '$(id d3)');" | sql \
  || fail "a legacy load in stock refused its dispatch"
[ "$(echo "select status from warehouse_entries where id = '$(id e2)';" | sql)" = "despachado" ] \
  || fail "a legacy load was not marked dispatched"
[ "$(echo "select type from warehouse_entry_events where entry_id = '$(id e2)';" | sql)" = "despachado" ] \
  || fail "the dispatch of a legacy load was not recorded"

# Data that breaks the new rules stops the migration and changes nothing.
refused "insert into warehouse_entries (source, owner_name) values ('viaje', 'No trip');" \
  "warehouse entries exist with an invalid origin, owner or threshold"
refused "insert into warehouse_entries (source, trip_id, owner_name) values ('tercero', '$(id d1)', 'With trip');" \
  "warehouse entries exist with an invalid origin, owner or threshold"
refused "insert into warehouse_entries (source, owner_name) values ('tercero', '  ');" \
  "warehouse entries exist with an invalid origin, owner or threshold"
refused "insert into warehouse_entries (source, owner_name, owner_rut) values ('tercero', 'Acme', ' ');" \
  "warehouse entries exist with an invalid origin, owner or threshold"
refused "insert into warehouse_entries (source, owner_name, threshold_days) values ('tercero', 'Acme', 0);" \
  "warehouse entries exist with an invalid origin, owner or threshold"
refused "insert into warehouse_entries (source, trip_id, owner_name) values ('viaje', '$(id d1)', 'A'), ('viaje', '$(id d1)', 'B');" \
  "a trip entered the warehouse more than once"
refused "insert into warehouse_entries (source, trip_id, owner_name) values ('viaje', '$(id d3)', 'Pending trip');" \
  "a warehouse entry comes from a trip that was not delivered"
refused "insert into warehouse_entries (id, source, owner_name, status) values ('$(id e1)', 'tercero', 'Twice', 'despachado'); insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e1)', '$(id d3)'), ('$(id e1)', '$(id d2)');" \
  "a warehouse load was dispatched more than once"
refused "insert into warehouse_entries (id, source, trip_id, owner_name, status) values ('$(id e1)', 'viaje', '$(id d1)', 'Own trip', 'despachado'); insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e1)', '$(id d1)');" \
  "a warehouse load was dispatched on its own origin trip"
refused "insert into warehouse_entries (source, owner_name, status) values ('tercero', 'No dispatch', 'despachado');" \
  "warehouse entries exist whose status does not match their dispatch"
refused "insert into warehouse_entries (id, source, owner_name) values ('$(id e1)', 'tercero', 'Dispatched in stock'); insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$(id e1)', '$(id d3)');" \
  "warehouse entries exist whose status does not match their dispatch"
refused "insert into warehouse_entries (id, source, owner_name) values ('$(id e1)', 'tercero', 'Odd event'); insert into warehouse_entry_events (entry_id, type) values ('$(id e1)', 'otro');" \
  "warehouse events exist with an unknown type"

"$cli" db reset > /dev/null 2>&1 || fail "final reset"
echo "ALL WAREHOUSE UPGRADE CHECKS PASSED"
