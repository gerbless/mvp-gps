#!/usr/bin/env bash
# Two people deciding one request at the same time (MVP-36): the second waits for the first and
# finds the request decided. It commits its own rows and removes them on exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
ops="00000000-0000-0000-0000-000000004401"
other_ops="00000000-0000-0000-0000-000000004402"
creator="00000000-0000-0000-0000-000000004403"
client="00000000-0000-0000-0000-0000000044c1"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

cleanup() {
  # An approval makes a trip (MVP-37), and a new trip writes its first event, which cannot be
  # deleted unless the trigger is off.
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
insert into clients (id, name, rut) values ('$client', 'Decide race client', '70000016-8');
insert into profiles (id, full_name, phone, role, client_id) values
  ('$ops', 'Race ops one', null, 'operaciones', null),
  ('$other_ops', 'Race ops two', null, 'operaciones', null),
  ('$creator', 'Race client person', null, 'cliente', '$client');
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

# race REQUEST A_DECISION A_REASON B_DECISION B_REASON: A decides and holds the request until B
# is waiting for it; then B decides. Leaves B's exit status in $second_status and its output in b.
race() {
  local req="$1"
  sql >"$output/a" 2>&1 <<SQL &
begin;
$(decision "$ops" "$req" "$2" "$3");
set local application_name = 'race-decided';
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
    held="$(echo "select count(*) from pg_stat_activity where application_name = 'race-decided';" | sql)"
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

echo 'approving and rejecting at once: one wins, the other is told it was decided'
req="00000000-0000-0000-0000-0000000044e1"
new_request "$req"
race "$req" aprobada "" rechazada "Too late"
[ "$second_status" != 0 ] || fail "the opposite decision was accepted"
grep -q "already decided" "$output/b" || fail "the second decision failed for another reason: $(cat "$output/b")"
[ "$(echo "select status || ',' || coalesce(reject_reason, '-') || ',' || decided_by from transport_requests where id = '$req';" | sql)" = "aprobada,-,$ops" ] \
  || fail "the request is not approved by the first person"

echo 'rejecting twice at once: both succeed and the first reason stays'
req="00000000-0000-0000-0000-0000000044e2"
new_request "$req"
race "$req" rechazada "First reason" rechazada "Second reason"
[ "$second_status" = 0 ] || fail "the same decision was refused: $(cat "$output/b")"
[ "$(echo "select status || ',' || reject_reason || ',' || decided_by from transport_requests where id = '$req';" | sql)" = "rechazada,First reason,$ops" ] \
  || fail "the second decision changed the request"

echo 'ALL DECIDE REQUEST CONCURRENCY CHECKS PASSED'
