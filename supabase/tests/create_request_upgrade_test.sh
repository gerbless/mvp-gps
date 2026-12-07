#!/usr/bin/env bash
# Applies the MVP-34 migration over requests created before it (MVP-34). It works on its own clone
# of the database as it was before the migration (MVP-73) and leaves the local database untouched.
# Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
before="20261206070000"

source supabase/tests/lib/clone.sh
clone_init "create_request" "$before"

sql() {
  clone_sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000042$1"
}

clone_fresh
sql <<SQL
insert into auth.users (id) values ('$(id 01)');
insert into clients (id, name, rut) values ('$(id c1)', 'Legacy client', '70000014-1');
insert into profiles (id, full_name, phone, role, client_id)
  values ('$(id 01)', 'Legacy person', null, 'cliente', '$(id c1)');
insert into transport_requests (id, client_id, created_by, origin_address, destination_address, pickup_at, cargo_description)
  values ('$(id b1)', '$(id c1)', '$(id 01)', 'Calle 1', 'Calle 2', '2026-12-20 12:00+00', 'Cemento'),
         ('$(id b2)', '$(id c1)', '$(id 01)', 'Calle 3', 'Calle 4', '2026-12-21 12:00+00', 'Fierro');
insert into request_contacts (request_id, role, name, phone)
  values ('$(id b1)', 'aviso', 'Ana', '+56911110001');
SQL
clone_migrate > /dev/null || fail "upgrade over legacy requests"

[ "$(echo "select count(*) from transport_requests where creation_key is null;" | sql)" = "2" ] \
  || fail "legacy requests changed"
[ "$(echo "select count(*) from request_contacts;" | sql)" = "1" ] || fail "legacy contacts changed"
[ "$(echo "select cargo_description from transport_requests where id = '$(id b1)';" | sql)" = "Cemento" ] \
  || fail "a legacy request changed"
[ "$(echo "select to_regprocedure('create_transport_request(uuid, uuid, uuid, text, uuid, text, timestamptz, text, jsonb)') is not null;" | sql)" = "t" ] \
  || fail "the function is missing"

# Requests without a key coexist; a key is used once per person.
echo "insert into transport_requests (client_id, created_by, origin_address, destination_address, pickup_at, cargo_description)
  values ('$(id c1)', '$(id 01)', 'a', 'b', now(), 'No key');" | sql || fail "a request without key was refused"
echo "insert into transport_requests (client_id, created_by, creation_key, origin_address, destination_address, pickup_at, cargo_description)
  values ('$(id c1)', '$(id 01)', '$(id f1)', 'a', 'b', now(), 'Keyed');" | sql || fail "a keyed request was refused"
echo "insert into transport_requests (client_id, created_by, creation_key, origin_address, destination_address, pickup_at, cargo_description)
  values ('$(id c1)', '$(id 01)', '$(id f1)', 'a', 'b', now(), 'Keyed again');" | sql 2>/dev/null \
  && fail "one person used a key twice"

echo "ALL CREATE REQUEST UPGRADE CHECKS PASSED"
