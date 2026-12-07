#!/usr/bin/env bash
# The helper that clones databases for the upgrade tests (MVP-73). It resets the local database a
# couple of times and leaves it at the latest migration. Local database only.
set -euo pipefail

cd "$(dirname "$0")/../.."
source supabase/tests/lib/clone.sh
container="$SUPABASE_DB_CONTAINER"
# The tests before this one can leave the server recovering for a moment.
clone_check_local

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

pg() {
  docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA "$@"
}

has_database() {
  [ "$(clone_admin -c "select 1 from pg_database where datname = '$1'")" = "1" ]
}

# The version before the latest migration: a real one, so a template can be built from it.
latest="$(ls supabase/migrations/*.sql | tail -1)"
before="$(ls supabase/migrations/*.sql | tail -2 | head -1 | xargs basename | cut -d_ -f1)"
[ -n "$before" ] || fail "no migration to build a template from"

# A template name depends on the migrations up to its version, and on nothing after it.
fake="$(mktemp -d)"
trap 'rm -rf "$fake"' EXIT
mkdir -p "$fake/supabase/migrations"
echo "select 1;" > "$fake/supabase/migrations/20200101000000_a.sql"
echo "select 2;" > "$fake/supabase/migrations/20200102000000_b.sql"
echo "select 3;" > "$fake/supabase/migrations/20200103000000_c.sql"
real_root="$CLONE_ROOT"
CLONE_ROOT="$fake"
first="$(clone_template_name 20200102000000)"
[ "$first" = "$(clone_template_name 20200102000000)" ] || fail "the same migrations gave two names"
echo "select 33;" > "$fake/supabase/migrations/20200103000000_c.sql"
[ "$first" = "$(clone_template_name 20200102000000)" ] || fail "a later migration changed the name"
echo "select 22;" > "$fake/supabase/migrations/20200102000000_b.sql"
[ "$first" != "$(clone_template_name 20200102000000)" ] || fail "a changed migration kept the name"
echo "select 11;" > "$fake/supabase/migrations/20200101000000_a.sql"
case "$(clone_template_name 20200101000000)" in tpl_20200101000000_*) ;; *) fail "the name does not carry the version" ;; esac
CLONE_ROOT="$real_root"

# A lock left by a process that died is taken over; one held by a live process is not.
true & dead=$!
wait "$dead"
ln -s "$dead" "$CLONE_LOCK"
clone_lock
[ "$(readlink "$CLONE_LOCK")" = "$$" ] || fail "a lock of a dead process was not taken over"
clone_unlock
[ ! -e "$CLONE_LOCK" ] && [ ! -L "$CLONE_LOCK" ] || fail "the lock was not released"
sleep 30 & live=$!
ln -s "$live" "$CLONE_LOCK"
( clone_lock ) > /dev/null 2>&1 &
waiter=$!
sleep 2
kill -0 "$waiter" 2>/dev/null || fail "a lock held by a live process was taken"
kill "$waiter" "$live" 2>/dev/null || true
wait "$waiter" "$live" 2>/dev/null || true
rm -f "$CLONE_LOCK"

# Without the local container nothing is attempted.
if (SUPABASE_DB_CONTAINER=no-such-container; clone_prepare_many "$before") > /dev/null 2>&1; then
  fail "a missing container was accepted"
fi

# A database that is not the local one is never reached: only the local container is used.
grep -q '127.0.0.1' supabase/tests/lib/clone.sh || fail "the helper does not pin the local host"

# The first build creates the template; the second finds it and does not reset `postgres`.
tpl="$(clone_template_name "$before")"
clone_admin -c "drop database if exists $tpl with (force)" > /dev/null
clone_prepare_many "$before"
has_database "$tpl" || fail "the template was not built"
[ "$(clone_admin -c "select datallowconn from pg_database where datname = '$tpl'")" = "f" ] \
  || fail "the template accepts connections"
[ "$(clone_admin -c "select datallowconn from pg_database where datname = 'postgres'")" = "t" ] \
  || fail "postgres stayed closed to new sessions"
[ "$(pg -c "select count(*) from supabase_migrations.schema_migrations where version = '$(basename "$latest" | cut -d_ -f1)'")" = "1" ] \
  || fail "postgres is not at the latest migration after building"
pg -c "drop table if exists public.clone_marker" -c "create table public.clone_marker (id int)"
started=$SECONDS
clone_prepare_many "$before"
[ $((SECONDS - started)) -lt 10 ] || fail "a template that exists was built again"
[ "$(pg -c "select to_regclass('public.clone_marker') is not null")" = "t" ] \
  || fail "preparing a template that exists reset postgres"

# A clone is the database before the migration, apart from postgres, and its changes stay in it.
clone_init clone_helper "$before"
trap 'clone_cleanup; rm -rf "$fake"' EXIT
clone_fresh
[ "$(clone_sql <<< "select to_regclass('public.clone_marker') is null")" = "t" ] || fail "the clone has data of postgres"
[ "$(clone_sql <<< "select count(*) from supabase_migrations.schema_migrations where version = '$(basename "$latest" | cut -d_ -f1)'")" = "0" ] \
  || fail "the clone is not before the latest migration"
echo "create table public.clone_scratch (id int);" | clone_sql
[ "$(pg -c "select to_regclass('public.clone_scratch') is null")" = "t" ] || fail "a change in the clone reached postgres"
clone_migrate > /dev/null || fail "the migration did not apply on the clone"
[ "$(clone_sql <<< "select count(*) from supabase_migrations.schema_migrations where version = '$(basename "$latest" | cut -d_ -f1)'")" = "1" ] \
  || fail "the migration was not recorded in the clone"
[ "$(pg -c "select to_regclass('public.clone_marker') is not null")" = "t" ] || fail "migrating the clone changed postgres"
clone_fresh
[ "$(clone_sql <<< "select to_regclass('public.clone_scratch') is null")" = "t" ] || fail "a fresh clone kept the earlier data"

# Several clones at the same time do not step on each other.
for n in 1 2 3; do
  (
    CLONE_DB="up_clone_helper_$n"
    CLONE_TPL="$tpl"
    clone_fresh
    echo "create table public.only_$n (id int);" | clone_sql
  ) &
done
wait
for n in 1 2 3; do
  [ "$(clone_admin -c "select count(*) from pg_database where datname = 'up_clone_helper_$n'")" = "1" ] || fail "clone $n was not created"
  [ "$(docker exec -i "$container" psql -U postgres -d "up_clone_helper_$n" -qtA -c "select count(*) from pg_tables where tablename like 'only\_%'")" = "1" ] \
    || fail "clone $n has tables of another clone"
  clone_admin -c "drop database up_clone_helper_$n with (force)" > /dev/null
done

# The clone is removed when its test ends, also when the test fails.
(
  clone_init clone_helper_failing "$before"
  clone_fresh
  has_database "up_clone_helper_failing" || exit 3
  exit 1
) || [ $? -eq 1 ] || fail "the failing test did not run"
has_database "up_clone_helper_failing" && fail "the clone of a failed test was left behind"
has_database "up_clone_helper" || fail "this test lost its own clone"

# Building never goes over a database that exists, and leaves it as it was.
status=0
clone_build_from_postgres postgres > /dev/null 2>&1 || status=$?
[ "$status" -ne 0 ] || fail "building over an existing database was accepted"
has_database postgres || fail "a refused build removed the database it would have replaced"

# Building must open postgres again even when it fails: this name is not valid for a database.
status=0
clone_build_from_postgres "bad-name" > /dev/null 2>&1 || status=$?
[ "$status" -ne 0 ] || fail "a build that cannot succeed was accepted"
[ "$(clone_admin -c "select datallowconn from pg_database where datname = 'postgres'")" = "t" ] \
  || fail "a failed build left postgres closed to new sessions"

# A template of an older build of the same version is dropped when it is built again.
stale="tpl_${before}_000000000000"
clone_admin -c "create database $stale template template0 owner postgres" > /dev/null
clone_admin -c "drop database $tpl with (force)" > /dev/null
clone_prepare_many "$before"
has_database "$stale" && fail "a stale template of the same version stayed"
has_database "$tpl" || fail "the template was not rebuilt"

# A later version is built from the template before it, with no reset: the other templates survive.
older="$(ls supabase/migrations/*.sql | tail -3 | head -1 | xargs basename | cut -d_ -f1)"
[ "$older" \< "$before" ] || fail "not enough migrations to test a derived template"
clone_prepare_many "$older"
older_tpl="$(clone_template_name "$older")"
has_database "$older_tpl" || fail "the older template was not built"
clone_admin -c "drop database if exists $tpl with (force)" > /dev/null
clone_prepare_many "$before"
has_database "$older_tpl" || fail "building a later template removed the older one"
clone_admin -c "drop database if exists inspect_derived with (force)" -c "create database inspect_derived template $tpl owner postgres" > /dev/null
[ "$(docker exec -i "$container" psql -U postgres -d inspect_derived -qtA -c "select count(*) from supabase_migrations.schema_migrations where version = '$before'")" = "1" ] \
  || fail "the derived template does not record its own version"
[ "$(docker exec -i "$container" psql -U postgres -d inspect_derived -qtA -c "select count(*) from supabase_migrations.schema_migrations where version > '$before'")" = "0" ] \
  || fail "the derived template has later migrations"
clone_admin -c "drop database inspect_derived with (force)" > /dev/null

pg -c "drop table if exists public.clone_marker"
clone_cleanup
echo "ALL CLONE HELPER CHECKS PASSED"
