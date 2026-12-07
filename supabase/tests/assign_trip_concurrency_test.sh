#!/usr/bin/env bash
# Two people assigning one trip at the same time (MVP-39): the second waits for the first and then
# finds the trip as the first left it. It commits its own rows and removes them on exit.
# Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000004201"
other_ops="00000000-0000-0000-0000-000000004202"
driver="00000000-0000-0000-0000-000000004203"
driver_two="00000000-0000-0000-0000-000000004204"
client="00000000-0000-0000-0000-0000000042c1"
request="00000000-0000-0000-0000-0000000042b1"
car="00000000-0000-0000-0000-0000000042a1"
car_two="00000000-0000-0000-0000-0000000042a2"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

# The history guards refuse deletion, so they are switched off while the rows go.
cleanup() {
  sql <<SQL
begin;
alter table vehicle_usage disable trigger vehicle_usage_guard;
alter table trip_assignments disable trigger trip_assignments_guard;
alter table trip_events disable trigger trip_events_immutable;
alter table driver_vehicle_assignments disable trigger driver_vehicle_assignments_guard;
delete from vehicle_usage where request_id = '$request';
delete from trip_assignments where trip_id in (select id from trips where request_id = '$request');
delete from trip_events where trip_id in (select id from trips where request_id = '$request');
delete from trips where request_id = '$request';
delete from driver_vehicle_assignments where driver_id in ('$driver', '$driver_two');
alter table vehicle_usage enable trigger vehicle_usage_guard;
alter table trip_assignments enable trigger trip_assignments_guard;
alter table trip_events enable trigger trip_events_immutable;
alter table driver_vehicle_assignments enable trigger driver_vehicle_assignments_guard;
delete from transport_requests where id = '$request';
delete from vehicles where id in ('$car', '$car_two');
delete from auth.users where id in ('$ops', '$other_ops', '$driver', '$driver_two');
delete from clients where id = '$client';
commit;
SQL
  rm -rf "$output"
}
trap cleanup EXIT

sql <<SQL
insert into auth.users (id) values ('$ops'), ('$other_ops'), ('$driver'), ('$driver_two');
insert into clients (id, name, rut) values ('$client', 'Assign race client', '70000022-2');
insert into profiles (id, full_name, phone, role, client_id) values
  ('$ops', 'Race ops one', null, 'operaciones', null),
  ('$other_ops', 'Race ops two', null, 'operaciones', null),
  ('$driver', 'Race driver', '+56911110042', 'conductor', null),
  ('$driver_two', 'Race driver two', '+56911110043', 'conductor', null);
insert into drivers (id) values ('$driver'), ('$driver_two');
insert into vehicles (id, plate) values ('$car', 'RAC421'), ('$car_two', 'RAC422');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('$request', '$client', '$ops', now(), 'Carga');
SQL

new_trip() {
  echo "insert into trips (id, request_id, client_id) values ('$1', '$request', '$client');" | sql
}

assign() {
  # who, trip, driver, vehicle
  echo "
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$1\",\"role\":\"authenticated\"}';
select assign_trip('$2', '$3', '$4')"
}

# race TRIP A_WHO A_DRIVER A_CAR B_WHO B_DRIVER B_CAR: A assigns and holds the trip until B is
# waiting for it; then B assigns. Leaves B's exit status in $second_status and its output in b.
race() {
  local trip="$1"
  sql >"$output/a" 2>&1 <<SQL &
begin;
$(assign "$2" "$trip" "$3" "$4");
set local application_name = 'race-assigned';
reset role;
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where not granted and locktype in ('transactionid', 'tuple')) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second assignment never waited for the first';
end \$\$;
commit;
SQL
  local first=$!
  local held=0
  for _ in $(seq 200); do
    held="$(echo "select count(*) from pg_stat_activity where application_name = 'race-assigned';" | sql)"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  [ "$held" != "0" ] || fail "the first assignment never started: $(cat "$output/a")"
  second_status=0
  sql >"$output/b" 2>&1 <<SQL || second_status=$?
begin;
$(assign "$5" "$trip" "$6" "$7");
commit;
SQL
  wait "$first" || fail "first assignment failed: $(cat "$output/a")"
}

echo 'assigning the same pair at once: both succeed and one assignment stays open'
trip="00000000-0000-0000-0000-0000000042d1"
new_trip "$trip"
race "$trip" "$ops" "$driver" "$car" "$other_ops" "$driver" "$car"
[ "$second_status" = 0 ] || fail "the same assignment was refused: $(cat "$output/b")"
[ "$(echo "select status from trips where id = '$trip';" | sql)" = "asignado" ] || fail "the trip is not assigned"
[ "$(echo "select count(*) from trip_events where trip_id = '$trip' and to_status = 'asignado';" | sql)" = "1" ] \
  || fail "the retry duplicated the event"
[ "$(echo "select count(*) from trip_assignments where trip_id = '$trip';" | sql)" = "1" ] \
  || fail "the retry duplicated the assignment"

echo 'assigning different pairs at once: the second reassigns and the history keeps both'
trip="00000000-0000-0000-0000-0000000042d2"
new_trip "$trip"
race "$trip" "$ops" "$driver" "$car" "$other_ops" "$driver_two" "$car_two"
[ "$second_status" = 0 ] || fail "the second assignment was refused: $(cat "$output/b")"
[ "$(echo "select driver_id || '/' || vehicle_id from trips where id = '$trip';" | sql)" = "$driver_two/$car_two" ] \
  || fail "the trip does not have the second pair"
[ "$(echo "select count(*) from trip_assignments where trip_id = '$trip' and released_at is null;" | sql)" = "1" ] \
  || fail "not exactly one open assignment"
[ "$(echo "select count(*) from trip_assignments where trip_id = '$trip';" | sql)" = "2" ] \
  || fail "the first assignment was lost"
[ "$(echo "select count(*) from trip_events where trip_id = '$trip' and to_status = 'asignado';" | sql)" = "1" ] \
  || fail "reassigning added an event of assignment"

echo 'ALL ASSIGN TRIP CONCURRENCY CHECKS PASSED'
