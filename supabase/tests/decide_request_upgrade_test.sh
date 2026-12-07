#!/usr/bin/env bash
# Applies the MVP-36 migration over requests decided before it (MVP-36). It works on its own clone
# of the database as it was before the migration (MVP-73) and leaves the local database untouched.
# Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
before="20261207000000"

source supabase/tests/lib/clone.sh
clone_init "decide_request" "$before"

sql() {
  clone_sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000045$1"
}

clone_fresh
sql <<SQL
insert into auth.users (id) values ('$(id 01)');
insert into clients (id, name, rut) values ('$(id c1)', 'Legacy client', '70000017-6');
insert into profiles (id, full_name, phone, role, client_id)
  values ('$(id 01)', 'Legacy person', null, 'cliente', '$(id c1)');
insert into transport_requests (id, client_id, created_by, origin_address, destination_address, pickup_at, cargo_description, status, reject_reason)
  values ('$(id b1)', '$(id c1)', '$(id 01)', 'Calle 1', 'Calle 2', '2026-12-20 12:00+00', 'Cemento', 'enviada', null),
         ('$(id b2)', '$(id c1)', '$(id 01)', 'Calle 3', 'Calle 4', '2026-12-21 12:00+00', 'Fierro', 'aprobada', null),
         ('$(id b3)', '$(id c1)', '$(id 01)', 'Calle 5', 'Calle 6', '2026-12-22 12:00+00', 'Arena', 'rechazada', 'Sin camiones'),
         ('$(id b4)', '$(id c1)', '$(id 01)', 'Calle 7', 'Calle 8', '2026-12-23 12:00+00', 'Grava', 'completada', null);
SQL
# A fingerprint of the columns that already existed, before and after the migration.
fingerprint="select md5(string_agg(row(id, client_id, created_by, origin_site_id, origin_address, destination_site_id,
  destination_address, pickup_at, cargo_description, status, reject_reason, created_at, creation_key)::text, '|' order by id))
  from transport_requests;"
before_rows="$(echo "$fingerprint" | sql)"
clone_migrate > /dev/null || fail "upgrade over requests in every state"
after_rows="$(echo "$fingerprint" | sql)"
[ -n "$before_rows" ] && [ "$before_rows" = "$after_rows" ] || fail "an existing request changed"
[ "$(echo "select count(*) from transport_requests;" | sql)" = "4" ] || fail "requests were added or lost"
[ "$(echo "select count(*) from transport_requests where decided_by is null and decided_at is null;" | sql)" = "4" ] \
  || fail "an existing request got a decision it never had"
[ "$(echo "select status || ',' || coalesce(reject_reason, '-') from transport_requests where id = '$(id b3)';" | sql)" = "rechazada,Sin camiones" ] \
  || fail "a rejected request changed"
[ "$(echo "select string_agg(status::text, ',' order by id) from transport_requests;" | sql)" = "enviada,aprobada,rechazada,completada" ] \
  || fail "a state changed"
[ "$(echo "select to_regprocedure('decide_transport_request(uuid, text, text)') is not null;" | sql)" = "t" ] \
  || fail "the function is missing"

# A request that was sent before the migration can be decided after it.
ops="$(id 02)"
echo "insert into auth.users (id) values ('$ops');
  insert into profiles (id, full_name, phone, role, client_id) values ('$ops', 'Legacy ops', null, 'operaciones', null);" | sql \
  || fail "could not add an operations person"
decided="$(echo "begin;
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$ops\",\"role\":\"authenticated\"}';
select decide_transport_request('$(id b1)', 'rechazada', 'Fuera de cobertura');
commit;" | sql 2>&1 | tail -1)"
[ "$decided" = "rechazada" ] || fail "a request sent before the migration could not be decided: $decided"
[ "$(echo "select reject_reason || ',' || (decided_by = '$ops') from transport_requests where id = '$(id b1)';" | sql)" = "Fuera de cobertura,true" ] \
  || fail "the decision was not recorded"

echo "ALL DECIDE REQUEST UPGRADE CHECKS PASSED"
