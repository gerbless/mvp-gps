#!/usr/bin/env bash
# Simultaneous delivery attempts on one notification (MVP-26). Session A stays open until
# session B is seen waiting for it. It commits its own rows and removes them on exit.
# Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000003101"
client="00000000-0000-0000-0000-0000000031c1"
request="00000000-0000-0000-0000-0000000031b1"
trip="00000000-0000-0000-0000-0000000031d1"
notification="00000000-0000-0000-0000-0000000031e1"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

query() {
  echo "$1;" | sql
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

# The history guards refuse deletion, so they are switched off while the rows go.
remove_rows() {
  sql <<SQL
begin;
alter table notification_attempts disable trigger notification_attempts_immutable;
alter table notifications disable trigger notifications_guard;
alter table trip_events disable trigger trip_events_immutable;
delete from notification_attempts where notification_id = '$notification';
delete from notifications where id = '$notification';
delete from trip_events where trip_id = '$trip';
delete from trips where id = '$trip';
alter table notification_attempts enable trigger notification_attempts_immutable;
alter table notifications enable trigger notifications_guard;
alter table trip_events enable trigger trip_events_immutable;
delete from transport_requests where id = '$request';
delete from auth.users where id = '$ops';
delete from clients where id = '$client';
commit;
SQL
}

cleanup() {
  remove_rows
  rm -rf "$output"
}
trap cleanup EXIT

reset_rows() {
  remove_rows
  sql <<SQL
insert into auth.users (id) values ('$ops');
insert into profiles (id, full_name, phone, role) values ('$ops', 'Race Ops', null, 'operaciones');
insert into clients (id, name, rut) values ('$client', 'Race Org', '70000007-9');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$request', '$client', '$ops', now(), 'Race');
insert into trips (id, request_id, client_id) values ('$trip', '$request', '$client');
insert into notifications (id, trip_id, channel, event, recipient, dedupe_key)
values ('$notification', '$trip', 'email', 'salida', 'ops@example.com', 'race-key');
SQL
}

attempt() {
  echo "insert into notification_attempts (notification_id, status, error) values ('$notification', '$1', $2)"
}

# race <first statement> <second statement>: runs the second while the first is uncommitted.
race() {
  sql >"$output/a" 2>&1 <<SQL &
begin;
$1;
select pg_advisory_xact_lock(3100);
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where not granted) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second session never waited for the first';
end \$\$;
commit;
SQL
  local leader=$!
  for _ in $(seq 200); do
    held="$(query "select count(*) from pg_locks where locktype = 'advisory' and objid = 3100")"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  second_status=0
  query "$2" >"$output/b" 2>&1 || second_status=$?
  wait "$leader" || fail "first session failed: $(cat "$output/a")"
}

refused() {
  [ "$second_status" != 0 ] && grep -q "$1" "$output/b" || fail "$2: $(cat "$output/b")"
}

accepted() {
  [ "$second_status" = 0 ] || fail "$1: $(cat "$output/b")"
}

equals() {
  actual="$(query "$1")"
  [ "$actual" = "$2" ] || fail "$3: expected $2, got $actual"
}

sent="select count(*) from notification_attempts where notification_id = '$notification' and status = 'enviado'"
total="select count(*) from notification_attempts where notification_id = '$notification'"
state="select status from notifications where id = '$notification'"

echo 'two simultaneous sends leave one'
reset_rows
race "$(attempt enviado null)" "$(attempt enviado null)"
refused 'was already sent' "second send"
equals "$sent" 1 "second send"
equals "$total" 1 "second send total"
equals "$state" enviado "second send state"

echo 'a failure racing a send keeps the send'
reset_rows
race "$(attempt fallido "'timeout'")" "$(attempt enviado null)"
accepted "send after failure"
equals "$total" 2 "send after failure total"
equals "$state" enviado "send after failure state"

echo 'a send racing a failure refuses the failure'
reset_rows
race "$(attempt enviado null)" "$(attempt fallido "'late'")"
refused 'was already sent' "failure after send"
equals "$total" 1 "failure after send total"
equals "$state" enviado "failure after send state"

echo 'ALL NOTIFICATION CONCURRENCY CHECKS PASSED'
