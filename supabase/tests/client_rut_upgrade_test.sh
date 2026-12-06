#!/usr/bin/env bash
# Applies the MVP-30 migration over data created before it (MVP-30). It resets the local
# database several times and leaves it freshly reset. Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
cli="node_modules/.bin/supabase"
before="20261206060000"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000041$1"
}

# A database before the migration.
old_database() {
  "$cli" db reset --version "$before" > /dev/null 2>&1 || fail "reset to $before"
}

upgrade() {
  "$cli" migration up --local 2>&1
}

# refused <rut sql literal>: a client without a valid RUT stops the migration and changes nothing.
refused() {
  old_database
  echo "insert into clients (name, rut) values ('Legacy', $1);" | sql || fail "could not create the legacy client: $1"
  output="$(upgrade || true)"
  echo "$output" | grep -q "clients exist without a valid RUT" || fail "not refused: $1"
  [ "$(echo "select to_regproc('canonical_rut') is null and to_regproc('guard_site_client') is null and to_regproc('is_valid_rut') is null;" | sql)" = "t" ] \
    || fail "the refused migration left objects behind: $1"
  [ "$(echo "select is_nullable from information_schema.columns where table_name = 'clients' and column_name = 'rut';" | sql)" = "YES" ] \
    || fail "the refused migration made the RUT mandatory: $1"
}

# Clients with a valid RUT survive, in canonical form, with their sites.
"$cli" db reset --version "$before" > /dev/null 2>&1 || fail "reset to $before"
sql <<SQL
insert into clients (id, name, rut) values
  ('$(id c1)', 'Dotted', '76.000.000-0'),
  ('$(id c2)', 'Plain', '12345678-5'),
  ('$(id c3)', 'Lower K', '20.000.003-k');
insert into sites (id, client_id, name, address) values
  ('$(id a1)', '$(id c1)', 'Main yard', 'Calle 1'),
  ('$(id a2)', '$(id c2)', 'Dock', null);
SQL
upgrade > /dev/null || fail "upgrade over clean legacy data"
[ "$(echo "select string_agg(rut, ',' order by name) from clients;" | sql)" = "76000000-0,20000003-K,12345678-5" ] \
  || fail "legacy RUT were not stored in canonical form"
[ "$(echo "select count(*) from sites;" | sql)" = "2" ] || fail "legacy sites lost"
[ "$(echo "select client_id from sites where id = '$(id a1)';" | sql)" = "$(id c1)" ] || fail "a legacy site changed client"
echo "update sites set client_id = '$(id c2)' where id = '$(id a1)';" | sql 2>/dev/null \
  && fail "a legacy site moved to another client"
echo "update sites set name = 'Renamed yard' where id = '$(id a1)';" | sql || fail "a legacy site could not be edited"
echo "insert into clients (name) values ('No RUT');" | sql 2>/dev/null && fail "a client without RUT was created after the upgrade"
echo "insert into clients (name, rut) values ('Dotted again', '11.111.111-1');" | sql || fail "a valid client was refused after the upgrade"
[ "$(echo "select rut from clients where name = 'Dotted again';" | sql)" = "11111111-1" ] || fail "a new client was not canonical"

# A client without a valid RUT stops the migration and changes nothing.
refused "null"
refused "'   '"
refused "'76000000-1'"
refused "'760000000'"

"$cli" db reset > /dev/null 2>&1 || fail "final reset"
echo "ALL CLIENT RUT UPGRADE CHECKS PASSED"
