#!/usr/bin/env bash
# Applies the MVP-26 migration over data created before it (MVP-26). It resets the local
# database several times and leaves it freshly reset. Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
cli="node_modules/.bin/supabase"
before="20261206020000"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

id() {
  echo "00000000-0000-0000-0000-0000000032$1"
}

old_database() {
  "$cli" db reset --version "$before" > /dev/null 2>&1 || fail "reset to $before"
  sql <<SQL
insert into auth.users (id) values ('$(id 01)');
insert into clients (id, name, rut) values ('$(id c1)', 'Upgrade Org', '70000005-2');
insert into profiles (id, full_name, phone, role) values ('$(id 01)', 'Ops', null, 'operaciones');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$(id b1)', '$(id c1)', '$(id 01)', now(), 'Carga');
insert into trips (id, request_id, client_id) values ('$(id d1)', '$(id b1)', '$(id c1)');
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
  [ "$(echo "select to_regproc('guard_notification') is null and to_regclass('evidence_storage_path_key') is null;" | sql)" = "t" ] \
    || fail "the refused migration left objects behind ($2)"
}

# Clean legacy rows survive the upgrade and then follow the new rules.
old_database
sql <<SQL
insert into evidence (trip_id, stage, kind, storage_path) values ('$(id d1)', 'salida', 'foto', 'legacy/salida.jpg');
insert into evidence_links (id, trip_id, token_hash, expires_at)
values ('$(id e1)', '$(id d1)', repeat('b', 64), now() + interval '90 days');
insert into notifications (id, trip_id, channel, event, recipient, dedupe_key, status) values
  ('$(id f1)', '$(id d1)', 'email', 'salida', 'ops@example.com', 'legacy-sent', 'enviado'),
  ('$(id f2)', '$(id d1)', 'email', 'llegada', 'ops@example.com', 'legacy-pending', 'pendiente');
insert into notification_attempts (notification_id, status, error)
values ('$(id f2)', 'fallido', 'legacy failure');
SQL
upgrade > /dev/null || fail "upgrade over clean legacy data"
[ "$(echo "select count(*) from evidence; " | sql)" = "1" ] || fail "legacy evidence lost"
[ "$(echo "select status from notifications where id = '$(id f1)';" | sql)" = "enviado" ] || fail "legacy sent notification changed"
echo "insert into notification_attempts (notification_id, status) values ('$(id f1)', 'enviado');" | sql 2>/dev/null \
  && fail "a legacy sent notification took another attempt"
echo "insert into notification_attempts (notification_id, status) values ('$(id f2)', 'enviado');" | sql \
  || fail "a legacy pending notification refused its attempt"
[ "$(echo "select status from notifications where id = '$(id f2)';" | sql)" = "enviado" ] || fail "legacy pending notification was not sent"
echo "update evidence_links set expires_at = now() + interval '1000 days' where id = '$(id e1)';" | sql 2>/dev/null \
  && fail "a legacy link was extended"
echo "update evidence_links set revoked_at = now() where id = '$(id e1)';" | sql || fail "a legacy link was not revoked"

# Data that breaks the new rules stops the migration and changes nothing.
refused "insert into evidence (trip_id, stage, kind, storage_path) values ('$(id d1)', 'salida', 'foto', ' ');" \
  "evidence exists with an empty path"
refused "insert into evidence (trip_id, stage, kind, storage_path) values ('$(id d1)', 'salida', 'foto', 'same.jpg'), ('$(id d1)', 'llegada', 'foto', 'same.jpg');" \
  "evidence exists with a repeated path"
refused "insert into evidence (trip_id, stage, kind, storage_path, signer_name) values ('$(id d1)', 'entrega', 'foto', 'photo.jpg', 'Recibe');" \
  "evidence exists with a signer where it does not belong"
refused "insert into evidence_links (trip_id, token_hash, expires_at) values ('$(id d1)', 'plain', now() + interval '1 day');" \
  "evidence links exist with a hash that is not a SHA-256"
refused "insert into evidence_links (trip_id, token_hash, expires_at) values ('$(id d1)', repeat('c', 64), now() - interval '1 day');" \
  "evidence links exist that expire before they are created"
refused "insert into notifications (trip_id, channel, event, recipient, dedupe_key) values ('$(id d1)', 'email', 'salida', ' ', 'blank');" \
  "incomplete notifications exist"
refused "insert into notifications (channel, event, recipient, dedupe_key) values ('email', 'salida', 'ops@example.com', 'no-trip');" \
  "incomplete notifications exist"
refused "insert into notifications (id, trip_id, channel, event, recipient, dedupe_key) values ('$(id f3)', '$(id d1)', 'email', 'salida', 'ops@example.com', 'k3'); insert into notification_attempts (notification_id, status) values ('$(id f3)', 'pendiente');" \
  "invalid delivery attempts exist"
refused "insert into notifications (id, trip_id, channel, event, recipient, dedupe_key) values ('$(id f3)', '$(id d1)', 'email', 'salida', 'ops@example.com', 'k3'); insert into notification_attempts (notification_id, status) values ('$(id f3)', 'fallido');" \
  "invalid delivery attempts exist"

"$cli" db reset > /dev/null 2>&1 || fail "final reset"
echo "ALL EVIDENCE AND NOTIFICATION UPGRADE CHECKS PASSED"
