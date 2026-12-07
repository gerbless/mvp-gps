#!/usr/bin/env bash
# Applies the MVP-41 migration over data created before it (MVP-41). It works on its own clone of
# the database as it was before the migration (MVP-73) and leaves the local database untouched.
# Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
before="20261207040000"

source supabase/tests/lib/clone.sh
clone_init "incidents_exceptions" "$before"

sql() {
  clone_sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000044$1"
}

# Trips d1 (with an incident without description, a blank one and a departure exception) and d2.
old_database() {
  clone_fresh
  sql <<SQL
insert into auth.users (id) values ('$(id 01)'), ('$(id 02)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000043-5');
insert into profiles (id, full_name, phone, role) values
  ('$(id 01)', 'Ops', null, 'operaciones'),
  ('$(id 02)', 'Driver', '+56911110044', 'conductor');
insert into drivers (id) values ('$(id 02)');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
insert into trips (id, request_id, client_id) values
  ('$(id d1)', '$(id b1)', '$(id c1)'),
  ('$(id d2)', '$(id b1)', '$(id c1)');
insert into incidents (trip_id, type, description, created_by) values
  ('$(id d1)', 'daño', null, '$(id 02)'),
  ('$(id d1)', 'retraso', '   ', '$(id 01)');
insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$(id d1)', 'Legacy departure', '$(id 01)', 'salida');
SQL
}

upgrade() {
  clone_migrate
}

# What the refused migration must not leave behind.
nothing_left() {
  [ "$(echo "select to_regproc('register_incident') is null and to_regproc('authorize_exception') is null and to_regproc('guard_incident') is null and to_regclass('trip_exceptions_trip_rule_key') is null;" | sql)" = "t" ] \
    || fail "the refused migration left objects behind"
  [ "$(echo "select count(*) from information_schema.columns where table_name = 'incidents' and column_name = 'client_key';" | sql)" = "0" ] \
    || fail "the refused migration left the retry key behind"
  [ "$(echo "select count(*) from pg_trigger where tgname in ('incidents_immutable', 'incidents_guard');" | sql)" = "0" ] \
    || fail "the refused migration left the incident guards behind"
}

# Several exceptions of one rule in a trip stop the migration and change nothing.
old_database
echo "insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$(id d1)', 'Legacy again', '$(id 01)', 'salida');" | sql \
  || fail "could not create the repeated legacy exception"
output="$(upgrade || true)"
grep -q "several rows for one trip and rule" <<<"$output" || fail "repeated exceptions did not stop the migration"
nothing_left
[ "$(echo "select count(*) from trip_exceptions;" | sql)" = "2" ] || fail "the refused migration changed the exceptions"

# Legacy incidents and exceptions survive and the new rules reach them.
old_database
upgrade > /dev/null || fail "upgrade over legacy data"
[ "$(echo "select count(*) from incidents;" | sql)" = "2" ] || fail "legacy incidents lost"
[ "$(echo "select count(*) from trip_exceptions;" | sql)" = "1" ] || fail "legacy exceptions lost"

# The old incidents are not checked and cannot change any more.
echo "update incidents set description = 'changed' where trip_id = '$(id d1)';" | sql 2>/dev/null \
  && fail "a legacy incident was updated after the upgrade"
echo "delete from incidents where trip_id = '$(id d1)';" | sql 2>/dev/null \
  && fail "a legacy incident was deleted after the upgrade"

as_ops="set local role authenticated; set local request.jwt.claims = '{\"sub\":\"$(id 01)\",\"role\":\"authenticated\"}';"
as_driver="set local role authenticated; set local request.jwt.claims = '{\"sub\":\"$(id 02)\",\"role\":\"authenticated\"}';"

# Operations registers on a legacy trip, and the new incident has to carry a reason.
echo "begin; $as_ops select register_incident('$(id d1)', 'daño', 'Golpe', '$(id e1)'); commit;" | sql > /dev/null \
  || fail "operations could not register an incident on a legacy trip"
[ "$(echo "select count(*) from incidents where trip_id = '$(id d1)';" | sql)" = "3" ] || fail "the new incident was not stored"
echo "begin; $as_ops select register_incident('$(id d1)', 'daño', ' ', null); commit;" | sql 2>/dev/null \
  && fail "an incident without a reason was registered after the upgrade"

# The legacy departure exception answers a repeated authorization; the delivery one is new.
legacy="$(echo "select id from trip_exceptions where trip_id = '$(id d1)' and rule = 'salida';" | sql)"
answered="$(echo "begin; $as_ops select authorize_exception('$(id d1)', 'salida', 'Another reason'); commit;" | sql | grep -E '^[0-9a-f-]{36}$' | head -1)"
[ "$answered" = "$legacy" ] || fail "the legacy exception was not answered"
echo "begin; $as_ops select authorize_exception('$(id d1)', 'entrega', 'Delivery'); commit;" | sql > /dev/null \
  || fail "operations could not authorize a delivery exception on a legacy trip"
[ "$(echo "select count(*) from trip_exceptions where trip_id = '$(id d1)';" | sql)" = "2" ] || fail "the exceptions are not two"

# The API no longer writes the tables directly.
echo "begin; $as_driver insert into incidents (trip_id, type, description) values ('$(id d1)', 'x', 'y'); commit;" | sql 2>/dev/null \
  && fail "a driver inserted an incident directly after the upgrade"
echo "begin; $as_ops insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$(id d2)', 'x', '$(id 01)', 'salida'); commit;" | sql 2>/dev/null \
  && fail "operations inserted an exception directly after the upgrade"

echo "ALL INCIDENT AND EXCEPTION UPGRADE CHECKS PASSED"
