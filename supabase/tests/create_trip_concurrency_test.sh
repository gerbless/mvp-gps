#!/usr/bin/env bash
# Two people approving one request at the same time make one trip, not two (MVP-37): the second
# waits for the first and finds the request approved. It commits its own rows and removes them on
# exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000004601"
other_ops="00000000-0000-0000-0000-000000004602"
creator="00000000-0000-0000-0000-000000004603"
client="00000000-0000-0000-0000-0000000046c1"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

cleanup() {
  # A new trip writes its first event, and events cannot be deleted unless the trigger is off.
  sql <<SQL
begin;
alter table trip_events disable trigger trip_events_immutable;
delete from trip_events where trip_id in (
  select t.id from trips t join transport_requests r on r.id = t.request_id where r.created_by = '$creator');
delete from trips where request_id in (select id from transport_requests where created_by = '$creator');
alter table trip_events enable trigger trip_events_immutable;
delete from transport_requests where created_by = '$creator';
delete from profiles where id in ('$ops', '$other_ops', '$creator');
delete from auth.users where id in ('$ops', '$other_ops', '$creator');
delete from clients where id = '$client';
commit;
SQL
  rm -rf "$output"
}
trap cleanup EXIT

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

sql <<SQL
insert into auth.users (id) values ('$ops'), ('$other_ops'), ('$creator');
insert into clients (id, name, rut) values ('$client', 'Trip race client', '70000018-4');
insert into profiles (id, full_name, phone, role, client_id) values
  ('$ops', 'Trip race ops one', null, 'operaciones', null),
  ('$other_ops', 'Trip race ops two', null, 'operaciones', null),
  ('$creator', 'Trip race client person', null, 'cliente', '$client');
SQL

new_request() {
  echo "insert into transport_requests (id, client_id, created_by, origin_address, destination_address, pickup_at, cargo_description)
    values ('$1', '$client', '$creator', 'Calle 1', 'Calle 2', now() + interval '1 day', 'Carga') returning id;" | sql >/dev/null
}

decision() {
  # who, request, decision, reason
  echo "
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$1\",\"role\":\"authenticated\"}';
select decide_transport_request('$2', '$3', '$4')"
}

trips_of() {
  echo "select count(*) from trips where request_id = '$1';" | sql
}

# race REQUEST A_DECISION A_REASON B_DECISION B_REASON: A decides and holds the request until B
# is waiting for it; then B decides. Leaves B's exit status in $second_status and its output in b.
race() {
  local req="$1"
  sql >"$output/a" 2>&1 <<SQL &
begin;
$(decision "$ops" "$req" "$2" "$3");
set local application_name = 'trip-race-decided';
reset role;
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where not granted and locktype in ('transactionid', 'tuple')) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second decision never waited for the first';
end \$\$;
commit;
SQL
  local first=$!
  local held=0
  for _ in $(seq 200); do
    held="$(echo "select count(*) from pg_stat_activity where application_name = 'trip-race-decided';" | sql)"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  [ "$held" != "0" ] || fail "the first decision never started: $(cat "$output/a")"
  second_status=0
  sql >"$output/b" 2>&1 <<SQL || second_status=$?
begin;
$(decision "$other_ops" "$req" "$4" "$5");
commit;
SQL
  wait "$first" || fail "first decision failed: $(cat "$output/a")"
}

echo 'approving twice at once: both succeed and there is one trip'
req="00000000-0000-0000-0000-0000000046e1"
new_request "$req"
race "$req" aprobada "" aprobada ""
[ "$second_status" = 0 ] || fail "the same approval was refused: $(cat "$output/b")"
[ "$(trips_of "$req")" = "1" ] || fail "two approvals at once made $(trips_of "$req") trips"
[ "$(echo "select status || ',' || decided_by from transport_requests where id = '$req';" | sql)" = "aprobada,$ops" ] \
  || fail "the request is not approved by the first person"
[ "$(echo "select status::text || ',' || client_id from trips where request_id = '$req';" | sql)" = "pendiente,$client" ] \
  || fail "the trip is not pending for the client"

echo 'approving and rejecting at once, the approval first: one trip and the rejection is refused'
req="00000000-0000-0000-0000-0000000046e2"
new_request "$req"
race "$req" aprobada "" rechazada "Too late"
[ "$second_status" != 0 ] || fail "the opposite decision was accepted"
grep -q "already decided" "$output/b" || fail "the rejection failed for another reason: $(cat "$output/b")"
[ "$(trips_of "$req")" = "1" ] || fail "the approved request does not have exactly one trip"

echo 'approving and rejecting at once, the rejection first: no trip and the approval is refused'
req="00000000-0000-0000-0000-0000000046e3"
new_request "$req"
race "$req" rechazada "No trucks" aprobada ""
[ "$second_status" != 0 ] || fail "the approval of a rejected request was accepted"
grep -q "already decided" "$output/b" || fail "the approval failed for another reason: $(cat "$output/b")"
[ "$(trips_of "$req")" = "0" ] || fail "a rejected request has a trip"
[ "$(echo "select status from transport_requests where id = '$req';" | sql)" = "rechazada" ] \
  || fail "the request is not rejected"

echo 'ALL CREATE TRIP CONCURRENCY CHECKS PASSED'
