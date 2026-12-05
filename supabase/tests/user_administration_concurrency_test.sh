#!/usr/bin/env bash
# The last two operators removed at the same time (MVP-70). Session A stays open until
# session B is seen waiting for it. It commits its own rows and removes them on exit.
# Local database without other operators only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
first="00000000-0000-0000-0000-000000000798"
second="00000000-0000-0000-0000-000000000799"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

others="$(echo "select count(*) from profiles where role = 'operaciones' and id not in ('$first', '$second');" | sql)"
[ "$others" = "0" ] || fail "the database already has operators: reset it first"

# Marking them as unfinished lets the rows go although they are the only operators.
remove_accounts() {
  sql <<SQL
update profiles set password_pending = true where id in ('$first', '$second');
delete from auth.users where id in ('$first', '$second');
SQL
}

cleanup() {
  remove_accounts
  rm -rf "$output"
}
trap cleanup EXIT

reset_accounts() {
  remove_accounts
  sql <<SQL
insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
  ('$first', 'race-first@admin.test', 'hash', now()), ('$second', 'race-second@admin.test', 'hash', now());
insert into profiles (id, full_name, role) values
  ('$first', 'Race First', 'operaciones'), ('$second', 'Race Second', 'operaciones');
SQL
}

# race <first statement> <second statement>: runs the second while the first is uncommitted.
race() {
  reset_accounts
  sql >"$output/a" 2>&1 <<SQL &
begin;
$1;
do \$\$
begin
  for attempt in 1..200 loop
    if exists (select 1 from pg_locks where locktype = 'advisory' and not granted) then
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
    held="$(echo "select count(*) from pg_locks where locktype = 'advisory' and granted;" | sql)"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  second_status=0
  echo "$2;" | sql >"$output/b" 2>&1 || second_status=$?
  wait "$leader" || fail "first session failed: $(cat "$output/a")"
}

remaining() {
  echo "select count(*) from profiles where id in ('$first', '$second') and active;" | sql
}

refused() {
  [ "$second_status" != 0 ] && grep -q 'last active operations account' "$output/b" ||
    fail "$1: $(cat "$output/b")"
  [ "$(remaining)" = "1" ] || fail "$1: no operator remains"
}

echo 'two simultaneous deactivations keep one operator'
race "update profiles set active = false where id = '$first'" \
  "update profiles set active = false where id = '$second'"
refused "deactivation"

echo 'two simultaneous account deletions keep one operator'
race "delete from auth.users where id = '$first'" "delete from auth.users where id = '$second'"
refused "deletion"

echo 'a deactivation and a deletion keep one operator'
race "update profiles set active = false where id = '$first'" "delete from auth.users where id = '$second'"
refused "mixed"

echo 'ALL USER ADMINISTRATION CONCURRENCY CHECKS PASSED'
