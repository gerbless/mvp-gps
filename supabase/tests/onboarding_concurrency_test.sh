#!/usr/bin/env bash
# Two sessions onboarding or discarding one account at the same time (MVP-20).
# Each case holds session A open until session B is seen waiting for it.
# It commits its own rows and removes them on exit. Local database only.
set -euo pipefail

container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
user="00000000-0000-0000-0000-000000000299"
output="$(mktemp -d)"

sql() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
}

cleanup() {
  echo "delete from auth.users where id = '$user';" | sql
  rm -rf "$output"
}
trap cleanup EXIT

reset_account() {
  sql <<SQL
delete from auth.users where id = '$user';
insert into auth.users (id, email, raw_user_meta_data, created_at)
values ('$user', 'race@onboarding.test', '{"onboarding_request": "mine"}', now() - interval '1 hour');
SQL
}

onboard="select onboard_user_records('$user', 'Race Person', 'operaciones')"
discard="select discard_account('$user', 'mine')"
release="select release_orphan_account('$user')"

# race <first statement> <second statement>: runs the second while the first is uncommitted.
race() {
  reset_account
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
  local first=$!
  for _ in $(seq 200); do
    held="$(echo "select count(*) from pg_locks where locktype = 'advisory' and granted;" | sql)"
    [ "$held" != "0" ] && break
    sleep 0.05
  done
  second_status=0
  echo "$2;" | sql >"$output/b" 2>&1 || second_status=$?
  wait "$first" || fail "first session failed: $(cat "$output/a")"
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

profiles() {
  echo "select count(*) from profiles where id = '$user';" | sql
}

echo 'a second onboarding waits and then sees the profile'
race "$onboard" "$onboard"
[ "$second_status" != 0 ] && grep -q 'account already has a profile' "$output/b" ||
  fail "second onboarding: $(cat "$output/b")"

echo 'a discard waits for an onboarding and keeps the account'
race "$onboard" "$discard"
[ "$second_status" = 0 ] && [ "$(cat "$output/b")" = "in_use" ] || fail "discard: $(cat "$output/b")"
[ "$(profiles)" = "1" ] || fail "the profile was removed"

echo 'an onboarding waits for a discard and then finds no account'
race "$discard" "$onboard"
[ "$second_status" != 0 ] && grep -q 'profiles_id_fkey' "$output/b" ||
  fail "onboarding after discard: $(cat "$output/b")"
[ "$(profiles)" = "0" ] || fail "a profile appeared"

echo 'a release waits for an onboarding and keeps the account'
race "$onboard" "$release"
[ "$second_status" = 0 ] && [ "$(cat "$output/b")" = "in_use" ] || fail "release: $(cat "$output/b")"
[ "$(profiles)" = "1" ] || fail "the profile was removed"

echo 'an onboarding waits for a release and then finds no account'
race "$release" "$onboard"
[ "$second_status" != 0 ] && grep -q 'profiles_id_fkey' "$output/b" ||
  fail "onboarding after release: $(cat "$output/b")"
[ "$(profiles)" = "0" ] || fail "a profile appeared"

echo 'ALL ONBOARDING CONCURRENCY CHECKS PASSED'
