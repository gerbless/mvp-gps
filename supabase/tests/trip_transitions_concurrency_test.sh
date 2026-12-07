#!/usr/bin/env bash
# Two people moving one trip at the same time (MVP-38): the second waits for the first and then
# finds the trip as the first left it. It commits its own rows and removes them on exit.
# Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000003901"
driver="00000000-0000-0000-0000-000000003902"
other_ops="00000000-0000-0000-0000-000000003903"
driver_two="00000000-0000-0000-0000-000000003904"
driver_three="00000000-0000-0000-0000-000000003905"
client="00000000-0000-0000-0000-0000000039c1"
request="00000000-0000-0000-0000-0000000039b1"
car="00000000-0000-0000-0000-0000000039a1"
car_two="00000000-0000-0000-0000-0000000039a2"
car_three="00000000-0000-0000-0000-0000000039a3"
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
alter table trip_exceptions disable trigger trip_exceptions_immutable;
delete from trip_exceptions where trip_id in (select id from trips where request_id = '$request');
delete from vehicle_usage where request_id = '$request';
delete from trip_assignments where trip_id in (select id from trips where request_id = '$request');
delete from trip_events where trip_id in (select id from trips where request_id = '$request');
delete from trips where request_id = '$request';
delete from driver_vehicle_assignments where driver_id in ('$driver', '$driver_two', '$driver_three');
alter table driver_vehicle_assignments enable trigger driver_vehicle_assignments_guard;
alter table vehicle_usage enable trigger vehicle_usage_guard;
alter table trip_assignments enable trigger trip_assignments_guard;
alter table trip_events enable trigger trip_events_immutable;
alter table trip_exceptions enable trigger trip_exceptions_immutable;
delete from transport_requests where id = '$request';
delete from vehicles where id in ('$car', '$car_two', '$car_three');
delete from auth.users where id in ('$ops', '$driver', '$other_ops', '$driver_two', '$driver_three');
delete from clients where id = '$client';
commit;
SQL
  rm -rf "$output"
}
trap cleanup EXIT

sql <<SQL
insert into auth.users (id) values ('$ops'), ('$driver'), ('$other_ops'), ('$driver_two'), ('$driver_three');
insert into clients (id, name, rut) values ('$client', 'Transition race client', '70000018-4');
insert into profiles (id, full_name, phone, role, client_id) values
  ('$ops', 'Race ops one', null, 'operaciones', null),
  ('$driver', 'Race driver', '+56911110038', 'conductor', null),
  ('$other_ops', 'Race ops two', null, 'operaciones', null),
  ('$driver_two', 'Race driver two', '+56911110039', 'conductor', null),
  ('$driver_three', 'Race driver three', '+56911110040', 'conductor', null);
insert into drivers (id) values ('$driver'), ('$driver_two'), ('$driver_three');
insert into vehicles (id, plate) values ('$car', 'RAC381'), ('$car_two', 'RAC382'), ('$car_three', 'RAC383');
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('$request', '$client', '$ops', now(), 'Carga');
SQL

# new_trip ID STATUS DRIVER CAR: a trip walked by the database owner to the status.
new_trip() {
  local steps=""
  case "$2" in
    asignado) steps="asignado" ;;
    entregado) steps="asignado aceptado en_origen en_transito en_destino entregado" ;;
  esac
  echo "insert into trips (id, request_id, client_id, driver_id, vehicle_id)
    values ('$1', '$request', '$client', '$3', '$4');" | sql
  for step in $steps; do
    [ "$step" = en_transito ] && echo "insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$1', 'race', '$ops', 'salida');" | sql
    [ "$step" = entregado ] && echo "insert into trip_exceptions (trip_id, reason, authorized_by, rule) values ('$1', 'race', '$ops', 'entrega');" | sql
    echo "update trips set status = '$step' where id = '$1';" | sql
  done
}

move() {
  # who, trip, status, reason
  echo "
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$1\",\"role\":\"authenticated\"}';
select transition_trip('$2', '$3', nullif('$4', ''))"
}

# race TRIP A_WHO A_STATUS A_REASON B_WHO B_STATUS B_REASON: A moves the trip and holds it until B
# is waiting for it; then B moves it. Leaves B's exit status in $second_status and its output in b.
race() {
  local trip="$1"
  sql >"$output/a" 2>&1 <<SQL &
begin;
$(move "$2" "$trip" "$3" "$4");
set local application_name = 'race-moved';
reset role;
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where not granted and locktype in ('transactionid', 'tuple')) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second move never waited for the first';
end \$\$;
commit;
SQL
  local first=$!
  local held=0
  for _ in $(seq 200); do
    held="$(echo "select count(*) from pg_stat_activity where application_name = 'race-moved';" | sql)"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  [ "$held" != "0" ] || fail "the first move never started: $(cat "$output/a")"
  second_status=0
  sql >"$output/b" 2>&1 <<SQL || second_status=$?
begin;
$(move "$5" "$trip" "$6" "$7");
commit;
SQL
  wait "$first" || fail "first move failed: $(cat "$output/a")"
}

events() {
  echo "select count(*) from trip_events where trip_id = '$1' and to_status = '$2';" | sql
}

echo 'accepting and cancelling at once: the cancellation finds an accepted trip and is refused'
trip="00000000-0000-0000-0000-0000000039d1"
new_trip "$trip" asignado "$driver" "$car"
race "$trip" "$driver" aceptado "" "$ops" cancelado "Too late"
[ "$second_status" != 0 ] || fail "the cancellation of an accepted trip was accepted"
grep -q "no permitida" "$output/b" || fail "the cancellation failed for another reason: $(cat "$output/b")"
[ "$(echo "select status from trips where id = '$trip';" | sql)" = "aceptado" ] || fail "the trip is not accepted"
[ "$(events "$trip" cancelado)" = "0" ] || fail "the refused cancellation left an event"

echo 'accepting twice at once: both succeed and the history has one event'
trip="00000000-0000-0000-0000-0000000039d2"
new_trip "$trip" asignado "$driver_two" "$car_two"
race "$trip" "$driver_two" aceptado "" "$driver_two" aceptado ""
[ "$second_status" = 0 ] || fail "the same acceptance was refused: $(cat "$output/b")"
[ "$(events "$trip" aceptado)" = "1" ] || fail "the retry duplicated the event"

echo 'closing twice at once: both succeed and the history has one event'
trip="00000000-0000-0000-0000-0000000039d3"
new_trip "$trip" entregado "$driver_three" "$car_three"
race "$trip" "$ops" cerrado "" "$other_ops" cerrado ""
[ "$second_status" = 0 ] || fail "the same closing was refused: $(cat "$output/b")"
[ "$(events "$trip" cerrado)" = "1" ] || fail "the retry duplicated the closing"
[ "$(echo "select actor_id from trip_events where trip_id = '$trip' and to_status = 'cerrado';" | sql)" = "$ops" ] \
  || fail "the closing is not the first person's"

echo 'ALL TRIP TRANSITION CONCURRENCY CHECKS PASSED'
