#!/usr/bin/env bash
# Two people registering the same incident or authorizing the same exception at the same time
# (MVP-41): the second waits for the first and then finds what the first left, so nothing is
# duplicated. It commits its own rows and removes them on exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000004301"
other_ops="00000000-0000-0000-0000-000000004302"
client="00000000-0000-0000-0000-0000000043c1"
request="00000000-0000-0000-0000-0000000043b1"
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
alter table incidents disable trigger incidents_immutable;
alter table trip_exceptions disable trigger trip_exceptions_immutable;
alter table trip_events disable trigger trip_events_immutable;
delete from incidents where trip_id in (select id from trips where request_id = '$request');
delete from trip_exceptions where trip_id in (select id from trips where request_id = '$request');
delete from trip_events where trip_id in (select id from trips where request_id = '$request');
delete from trips where request_id = '$request';
alter table incidents enable trigger incidents_immutable;
alter table trip_exceptions enable trigger trip_exceptions_immutable;
alter table trip_events enable trigger trip_events_immutable;
delete from transport_requests where id = '$request';
delete from auth.users where id in ('$ops', '$other_ops');
delete from clients where id = '$client';
commit;
SQL
  rm -rf "$output"
}
trap cleanup EXIT

sql <<SQL
insert into auth.users (id) values ('$ops'), ('$other_ops');
insert into clients (id, name, rut) values ('$client', 'Incident race client', '70000042-7');
insert into profiles (id, full_name, phone, role, client_id) values
  ('$ops', 'Race ops one', null, 'operaciones', null),
  ('$other_ops', 'Race ops two', null, 'operaciones', null);
insert into transport_requests (id, client_id, created_by, pickup_at, cargo_description)
  values ('$request', '$client', '$ops', now(), 'Carga');
SQL

new_trip() {
  echo "insert into trips (id, request_id, client_id) values ('$1', '$request', '$client');" | sql
}

# as WHO STATEMENT: the statement as a signed-in person.
as() {
  echo "
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$1\",\"role\":\"authenticated\"}';
$2"
}

# race TRIP A_WHO A_STATEMENT B_WHO B_STATEMENT: A runs its statement and holds the trip until B is
# waiting for it; then B runs its own. Leaves B's exit status in $second_status and the output of
# each in a and b.
race() {
  sql >"$output/a" 2>&1 <<SQL &
begin;
$(as "$2" "$3");
set local application_name = 'race-registered';
reset role;
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where not granted and locktype in ('transactionid', 'tuple')) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second call never waited for the first';
end \$\$;
commit;
SQL
  local first=$!
  local held=0
  for _ in $(seq 200); do
    held="$(echo "select count(*) from pg_stat_activity where application_name = 'race-registered';" | sql)"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  [ "$held" != "0" ] || fail "the first call never started: $(cat "$output/a")"
  second_status=0
  sql >"$output/b" 2>&1 <<SQL || second_status=$?
begin;
$(as "$4" "$5");
commit;
SQL
  wait "$first" || fail "first call failed: $(cat "$output/a")"
}

echo 'authorizing the same rule at once: both answer the same exception and one row stays'
trip="00000000-0000-0000-0000-0000000043d1"
new_trip "$trip"
race "$trip" "$ops" "select authorize_exception('$trip', 'entrega', 'First reason')" \
  "$other_ops" "select authorize_exception('$trip', 'entrega', 'Second reason')"
[ "$second_status" = 0 ] || fail "the repeated authorization was refused: $(cat "$output/b")"
[ "$(echo "select count(*) from trip_exceptions where trip_id = '$trip' and rule = 'entrega';" | sql)" = "1" ] \
  || fail "the exception was duplicated"
[ "$(echo "select reason || '/' || authorized_by from trip_exceptions where trip_id = '$trip';" | sql)" = "First reason/$ops" ] \
  || fail "the first authorization is not the one that stayed"
grep -q "$(echo "select id from trip_exceptions where trip_id = '$trip';" | sql)" "$output/b" \
  || fail "the second call did not answer the exception that stayed"

echo 'authorizing different rules at once: both are stored'
trip="00000000-0000-0000-0000-0000000043d2"
new_trip "$trip"
race "$trip" "$ops" "select authorize_exception('$trip', 'salida', 'Departure')" \
  "$other_ops" "select authorize_exception('$trip', 'entrega', 'Delivery')"
[ "$second_status" = 0 ] || fail "the second authorization was refused: $(cat "$output/b")"
[ "$(echo "select string_agg(rule, ',' order by rule) from trip_exceptions where trip_id = '$trip';" | sql)" = "entrega,salida" ] \
  || fail "the two rules are not both stored"

echo 'registering with the same key at once: both answer the same incident and one row stays'
trip="00000000-0000-0000-0000-0000000043d3"
key="00000000-0000-0000-0000-0000000043e1"
new_trip "$trip"
race "$trip" "$ops" "select register_incident('$trip', 'daño', 'Golpe', '$key')" \
  "$ops" "select register_incident('$trip', 'daño', 'Golpe', '$key')"
[ "$second_status" = 0 ] || fail "the retry was refused: $(cat "$output/b")"
[ "$(echo "select count(*) from incidents where trip_id = '$trip';" | sql)" = "1" ] \
  || fail "the incident was duplicated"
grep -q "$(echo "select id from incidents where trip_id = '$trip';" | sql)" "$output/b" \
  || fail "the retry did not answer the incident that stayed"

echo 'registering different incidents at once: both are stored'
trip="00000000-0000-0000-0000-0000000043d4"
new_trip "$trip"
race "$trip" "$ops" "select register_incident('$trip', 'daño', 'Uno', '00000000-0000-0000-0000-0000000043e2')" \
  "$other_ops" "select register_incident('$trip', 'retraso', 'Dos', '00000000-0000-0000-0000-0000000043e3')"
[ "$second_status" = 0 ] || fail "the second incident was refused: $(cat "$output/b")"
[ "$(echo "select count(*) from incidents where trip_id = '$trip';" | sql)" = "2" ] \
  || fail "the two incidents are not both stored"

echo 'ALL INCIDENT AND EXCEPTION CONCURRENCY CHECKS PASSED'
