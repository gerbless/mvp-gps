#!/usr/bin/env bash
# Two attempts to file one request at the same time (MVP-34): the second waits for the first and
# returns its request. It commits its own rows and removes them on exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
user="00000000-0000-0000-0000-000000004301"
client="00000000-0000-0000-0000-0000000043c1"
site="00000000-0000-0000-0000-0000000043a1"
key="00000000-0000-0000-0000-0000000043f1"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

cleanup() {
  sql <<SQL
delete from transport_requests where created_by = '$user';
delete from profiles where id = '$user';
delete from auth.users where id = '$user';
delete from sites where id = '$site';
delete from clients where id = '$client';
SQL
  rm -rf "$output"
}
trap cleanup EXIT

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

sql <<SQL
insert into auth.users (id) values ('$user');
insert into clients (id, name, rut) values ('$client', 'Race client', '70000015-K');
insert into profiles (id, full_name, phone, role, client_id) values ('$user', 'Race person', null, 'cliente', '$client');
insert into sites (id, client_id, name) values ('$site', '$client', 'Race site');
SQL

attempt="
set local role authenticated;
set local request.jwt.claims = '{\"sub\":\"$user\",\"role\":\"authenticated\"}';
select create_transport_request('$key', null, '$site', null, null, 'Calle 2', now() + interval '1 day', 'Carga',
  '[{\"role\":\"responsable_origen\",\"name\":\"O\",\"phone\":\"+56911110001\"},
    {\"role\":\"responsable_destino\",\"name\":\"D\",\"phone\":\"+56911110002\"},
    {\"role\":\"aviso\",\"name\":\"A\",\"phone\":\"+56911110003\"}]'::jsonb)"

echo 'two attempts with one key are one request'
sql >"$output/a" 2>&1 <<SQL &
begin;
$attempt;
set local application_name = 'race-created';
reset role;
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where not granted and locktype in ('transactionid', 'tuple')) then
      return;
    end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second attempt never waited for the first';
end \$\$;
commit;
SQL
first=$!
for _ in $(seq 200); do
  held="$(echo "select count(*) from pg_stat_activity where application_name = 'race-created';" | sql)"
  [ "$held" != "0" ] && break
  sleep 0.05
done
[ "$held" != "0" ] || fail "the first attempt never filed: $(cat "$output/a")"
second_status=0
sql >"$output/b" 2>&1 <<SQL || second_status=$?
begin;
$attempt;
commit;
SQL
wait "$first" || fail "first attempt failed: $(cat "$output/a")"
[ "$second_status" = 0 ] || fail "second attempt failed: $(cat "$output/b")"

first_id="$(grep -Eo '[0-9a-f]{8}-[0-9a-f-]{27}' "$output/a" | head -1)"
second_id="$(grep -Eo '[0-9a-f]{8}-[0-9a-f-]{27}' "$output/b" | head -1)"
[ -n "$first_id" ] && [ "$first_id" = "$second_id" ] || fail "the attempts returned $first_id and $second_id"
[ "$(echo "select count(*) from transport_requests where created_by = '$user';" | sql)" = "1" ] \
  || fail "more than one request"
[ "$(echo "select count(*) from request_contacts where request_id = '$first_id';" | sql)" = "3" ] \
  || fail "contacts were repeated or missing"

echo 'ALL CREATE REQUEST CONCURRENCY CHECKS PASSED'
