#!/usr/bin/env bash
# Simultaneous dispatches, resolutions and alerts on one warehouse load (MVP-27). Session A
# stays open until session B is seen waiting for it. It commits its own rows and removes them
# on exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000003601"
client="00000000-0000-0000-0000-0000000036c1"
request="00000000-0000-0000-0000-0000000036b1"
trip="00000000-0000-0000-0000-0000000036d1"
entry="00000000-0000-0000-0000-0000000036e1"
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

# The history guards refuse deletion, so the rows go with triggers off for this transaction only.
remove_rows() {
  sql <<SQL
begin;
set local session_replication_role = replica;
delete from warehouse_dispatches where entry_id = '$entry';
delete from warehouse_entry_events where entry_id = '$entry';
delete from warehouse_entries where id = '$entry';
delete from trip_events where trip_id = '$trip';
delete from trips where id = '$trip';
delete from transport_requests where id = '$request';
delete from profiles where id = '$ops';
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
insert into clients (id, name, rut) values ('$client', 'Race Org', '70000019-2');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$request', '$client', '$ops', now(), 'Race');
insert into trips (id, request_id, client_id) values ('$trip', '$request', '$client');
insert into warehouse_entries (id, source, owner_name) values ('$entry', 'tercero', 'Race Owner');
SQL
}

dispatch="insert into warehouse_dispatches (entry_id, dispatch_trip_id) values ('$entry', '$trip')"
resolve="update warehouse_entries set status = 'resuelto' where id = '$entry'"
alert="insert into warehouse_entry_events (entry_id, type) values ('$entry', 'alerta')"

# race <first statement> <second statement>: runs the second while the first is uncommitted.
race() {
  sql >"$output/a" 2>&1 <<SQL &
begin;
$1;
select pg_advisory_xact_lock(3600);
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
    held="$(query "select count(*) from pg_locks where locktype = 'advisory' and objid = 3600")"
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

equals() {
  actual="$(query "$1")"
  [ "$actual" = "$2" ] || fail "$3: expected $2, got $actual"
}

state="select status from warehouse_entries where id = '$entry'"
dispatches="select count(*) from warehouse_dispatches where entry_id = '$entry'"
history="select coalesce(string_agg(type, ' ' order by created_at), '') from warehouse_entry_events where entry_id = '$entry'"

echo 'two simultaneous dispatches leave one'
reset_rows
race "$dispatch" "$dispatch"
refused 'only a load in stock can be dispatched' "second dispatch"
equals "$dispatches" 1 "second dispatch count"
equals "$state" despachado "second dispatch state"
equals "$history" 'ingreso despachado' "second dispatch history"

echo 'a resolution racing a dispatch keeps the dispatch'
reset_rows
race "$dispatch" "$resolve"
refused 'keeps its status' "resolution after dispatch"
equals "$dispatches" 1 "resolution after dispatch count"
equals "$state" despachado "resolution after dispatch state"
equals "$history" 'ingreso despachado' "resolution after dispatch history"

echo 'a dispatch racing a resolution refuses the dispatch'
reset_rows
race "$resolve" "$dispatch"
refused 'only a load in stock can be dispatched' "dispatch after resolution"
equals "$dispatches" 0 "dispatch after resolution count"
equals "$state" resuelto "dispatch after resolution state"
equals "$history" 'ingreso resuelto' "dispatch after resolution history"

echo 'an alert racing a dispatch is refused'
reset_rows
race "$dispatch" "$alert"
refused 'an alert applies only to a load in stock' "alert after dispatch"
equals "$history" 'ingreso despachado' "alert after dispatch history"

echo 'ALL WAREHOUSE CONCURRENCY CHECKS PASSED'
