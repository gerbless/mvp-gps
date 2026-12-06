#!/usr/bin/env bash
# Simultaneous acceptances, assignments and role changes (MVP-24). Session A stays open
# until session B is seen waiting for it. It commits its own rows and removes them on
# exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000002601"
first="00000000-0000-0000-0000-000000002602"
second="00000000-0000-0000-0000-000000002603"
loose="00000000-0000-0000-0000-000000002604"
client="00000000-0000-0000-0000-0000000026c1"
request="00000000-0000-0000-0000-0000000026b1"
car="00000000-0000-0000-0000-0000000026a1"
other_car="00000000-0000-0000-0000-0000000026a2"
trip="00000000-0000-0000-0000-0000000026d1"
other_trip="00000000-0000-0000-0000-0000000026d2"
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
alter table vehicle_usage disable trigger vehicle_usage_guard;
alter table driver_vehicle_assignments disable trigger driver_vehicle_assignments_guard;
alter table trip_assignments disable trigger trip_assignments_guard;
alter table trip_events disable trigger trip_events_immutable;
delete from vehicle_usage where request_id = '$request';
delete from trip_assignments where trip_id in (select id from trips where request_id = '$request');
delete from trip_events where trip_id in (select id from trips where request_id = '$request');
delete from trips where request_id = '$request';
delete from driver_vehicle_assignments where driver_id in ('$first', '$second', '$loose');
alter table vehicle_usage enable trigger vehicle_usage_guard;
alter table driver_vehicle_assignments enable trigger driver_vehicle_assignments_guard;
alter table trip_assignments enable trigger trip_assignments_guard;
alter table trip_events enable trigger trip_events_immutable;
delete from transport_requests where id = '$request';
delete from vehicles where id in ('$car', '$other_car');
update profiles set password_pending = true where id = '$ops';
delete from auth.users where id in ('$ops', '$first', '$second', '$loose');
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
insert into auth.users (id) values ('$ops'), ('$first'), ('$second'), ('$loose');
insert into profiles (id, full_name, phone, role) values
  ('$ops', 'Race Ops', null, 'operaciones'),
  ('$first', 'Race One', '+56911110011', 'conductor'),
  ('$second', 'Race Two', '+56911110012', 'conductor'),
  ('$loose', 'Race Loose', '+56911110013', 'conductor');
insert into drivers (id) values ('$first'), ('$second');
insert into vehicles (id, plate) values ('$car', 'RACE01'), ('$other_car', 'RACE02');
insert into clients (id, name, rut) values ('$client', 'Race Org', '70000017-6');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
values ('$request', '$client', '$ops', now(), 'Race');
SQL
}

new_trip() {
  echo "insert into trips (id, request_id, client_id, driver_id, vehicle_id, status) values ('$1', '$request', '$client', '$2', '$3', 'asignado')"
}

accept() {
  echo "update trips set status = 'aceptado' where id = '$1'"
}

# race <first statement> <second statement>: runs the second while the first is uncommitted.
race() {
  sql >"$output/a" 2>&1 <<SQL &
begin;
$1;
select pg_advisory_xact_lock(2600);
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
    held="$(query "select count(*) from pg_locks where locktype = 'advisory' and objid = 2600")"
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

active_trips="select count(*) from trips where request_id = '$request' and status = 'aceptado'"
usages="select count(*) from vehicle_usage where request_id = '$request'"
open_pair="select count(*) from driver_vehicle_assignments where driver_id = '$first' and vehicle_id = '$car' and unassigned_at is null"
close_pair="update driver_vehicle_assignments set unassigned_at = now() where driver_id = '$first' and vehicle_id = '$car' and unassigned_at is null"

echo 'one driver accepting two trips gets one'
reset_rows
query "$(new_trip "$trip" "$first" "$car")"
query "$(new_trip "$other_trip" "$first" "$other_car")"
race "$(accept "$trip")" "$(accept "$other_trip")"
refused trips_one_active_per_driver "same driver"
equals "$active_trips" 1 "same driver"
equals "$usages" 1 "same driver usage"

echo 'one vehicle accepted by two drivers gets one'
reset_rows
query "$(new_trip "$trip" "$first" "$car")"
query "$(new_trip "$other_trip" "$second" "$car")"
race "$(accept "$trip")" "$(accept "$other_trip")"
refused trips_one_active_per_vehicle "same vehicle"
equals "$active_trips" 1 "same vehicle"

echo 'a removal waits for the trip that is taking the vehicle'
reset_rows
query "insert into driver_vehicle_assignments (driver_id, vehicle_id) values ('$first', '$car')"
race "$(new_trip "$trip" "$first" "$car")" "$close_pair"
refused 'an unfinished trip uses this assignment' "trip then removal"
equals "$open_pair" 1 "trip then removal"

echo 'a trip taking a vehicle being removed assigns it again'
reset_rows
query "insert into driver_vehicle_assignments (driver_id, vehicle_id) values ('$first', '$car')"
race "$close_pair" "$(new_trip "$trip" "$first" "$car")"
accepted "removal then trip"
equals "$open_pair" 1 "removal then trip"

echo 'two trips assigning the same new vehicle leave one assignment'
reset_rows
race "$(new_trip "$trip" "$first" "$car")" "$(new_trip "$other_trip" "$first" "$car")"
accepted "double automatic assignment"
equals "$open_pair" 1 "double automatic assignment"

echo 'a role change cannot slip past a new driver record'
reset_rows
race "insert into drivers (id) values ('$loose')" "update profiles set role = 'operaciones' where id = '$loose'"
refused 'keeps the driver role' "record then role"

echo 'a new driver record cannot slip past a role change'
reset_rows
race "update profiles set role = 'operaciones' where id = '$loose'" "insert into drivers (id) values ('$loose')"
refused 'only a driver profile' "role then record"

echo 'ALL VEHICLE USAGE CONCURRENCY CHECKS PASSED'
