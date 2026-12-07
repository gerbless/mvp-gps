#!/usr/bin/env bash
# Cloned databases for the upgrade tests (MVP-73). Source this file; it never runs on its own.
# Local database only: it talks to the local Supabase container and nothing else.
#
# A template is the database as it was before one migration. It is built once per previous version
# and per content of the migrations up to it, then every test clones it in under a second instead of
# resetting the local database (about 30 seconds). A test works on its own clone, so the database
# `postgres` is not touched and several tests can run at once.
#
#   clone_prepare_many <version>...   build the missing templates, then leave `postgres` at the latest migration
#   clone_init <test name> <version>  give this test its own database (removed on exit)
#   clone_fresh                       the database as it was before the migration, again
#   clone_sql / clone_migrate         psql and `migration up` against that database

: "${SUPABASE_DB_CONTAINER:=supabase_db_mvp-gps}"
: "${SUPABASE_DB_PORT:=54322}"
CLONE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
CLONE_CLI="$CLONE_ROOT/node_modules/.bin/supabase"
CLONE_LOCK="${TMPDIR:-/tmp}/logitrack-clone.lock.link"

clone_fail() {
  echo "FAILED: $1" >&2
  exit 1
}

# supabase_admin on template1: `postgres` is not a superuser and the database being copied cannot
# be the one this session is connected to.
clone_admin() {
  docker exec -i "$SUPABASE_DB_CONTAINER" psql -U supabase_admin -d template1 -v ON_ERROR_STOP=1 -qtA "$@"
}

clone_check_local() {
  [ "$(docker inspect -f '{{.State.Running}}' "$SUPABASE_DB_CONTAINER" 2>/dev/null)" = "true" ] \
    || clone_fail "the local database container $SUPABASE_DB_CONTAINER is not running"
  # A test that kills sessions can leave the server recovering for a moment: wait for it.
  clone_wait_ready || clone_fail "the local database does not accept connections"
}

# One clone or template build at a time. A lock left by a process that died is taken over.
clone_lock() {
  local owner waited=0
  # The lock is a symlink to the pid of its owner: creating it and naming its owner is one atomic step.
  until ln -s "$$" "$CLONE_LOCK" 2>/dev/null; do
    owner="$(readlink "$CLONE_LOCK" 2>/dev/null || true)"
    # Only a lock still held by the same dead owner is removed, so a lock just taken by another is safe.
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null && [ "$(readlink "$CLONE_LOCK" 2>/dev/null)" = "$owner" ]; then
      rm -f "$CLONE_LOCK"
      continue
    fi
    sleep 0.3
    waited=$((waited + 1))
    [ $waited -lt 3000 ] || clone_fail "the clone lock $CLONE_LOCK has been held for 15 minutes"
  done
}

clone_unlock() {
  rm -f "$CLONE_LOCK"
}

# tpl_<version>_<hash of the migrations up to that version>: changing an earlier migration gives
# another name, so a stale template is never reused.
clone_template_name() {
  local hash
  hash="$(cd "$CLONE_ROOT/supabase/migrations" \
    && for file in *.sql; do [ "${file%%_*}" \> "$1" ] || echo "$file"; done | xargs shasum | shasum | cut -c1-12)"
  echo "tpl_${1}_${hash}"
}

clone_template_exists() {
  [ "$(clone_admin -c "select 1 from pg_database where datname = '$1'")" = "1" ]
}

# `supabase db reset` drops every database but `postgres`, templates included, so a reset is the
# last resort: only the oldest missing version needs one. A later version is its predecessor's
# template plus the migrations in between, applied with psql to a clone.

# Builds a template from `postgres`, which stays closed to new sessions only while it is copied
# and is opened again whatever happens. `postgres` must already be at that version.
# The background workers of pg_net and pg_cron keep sessions on `postgres` too, so they are ended as
# well; pg_net sometimes crashes when that happens and the server recovers by itself in a few
# seconds: the copy is tried again once it accepts connections.
clone_build_from_postgres() {
  local tpl="$1" attempt status
  # Never build over a database that exists: a failed attempt below drops what it may have half made.
  ! clone_template_exists "$tpl" || return 1
  for attempt in 1 2 3 4; do
    status=0
    # The status is kept without leaving on a failure: `postgres` must be opened again first.
    clone_admin > /dev/null 2>&1 <<SQL || status=1
alter database postgres allow_connections false;
select count(pg_terminate_backend(pid)) from pg_stat_activity where datname = 'postgres' and pid <> pg_backend_pid();
create database $tpl template postgres owner postgres;
SQL
    clone_wait_ready
    clone_admin -c "alter database postgres allow_connections true" > /dev/null 2>&1 || status=1
    if [ $status -eq 0 ]; then
      # Nobody connects to a template, so copying it never finds another session.
      clone_admin -c "alter database $tpl allow_connections false" > /dev/null
      return
    fi
    clone_admin -c "drop database if exists $tpl with (force)" > /dev/null 2>&1 || true
  done
  return 1
}

# Waits until the server accepts connections.
clone_wait_ready() {
  local attempt
  for attempt in $(seq 1 60); do
    clone_admin -c "select 1" > /dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

# clone_build_from_template <template> <its version> <version> <new template>
clone_build_from_template() {
  local base="$1" base_version="$2" version="$3" tpl="$4" work="work_$4" file number name
  clone_admin -c "drop database if exists $work with (force)" -c "create database $work template $base owner postgres" > /dev/null || return 1
  for file in "$CLONE_ROOT"/supabase/migrations/*.sql; do
    number="$(basename "$file" | cut -d_ -f1)"
    { [ "$number" \> "$base_version" ] && ! [ "$number" \> "$version" ]; } || continue
    name="$(basename "$file" .sql)"
    name="${name#*_}"
    docker exec -i "$SUPABASE_DB_CONTAINER" psql -U postgres -d "$work" -v ON_ERROR_STOP=1 -q > /dev/null < "$file" \
      && docker exec -i "$SUPABASE_DB_CONTAINER" psql -U postgres -d "$work" -v ON_ERROR_STOP=1 -qtA > /dev/null \
        -c "insert into supabase_migrations.schema_migrations (version, name) values ('$number', '$name')" \
      || { clone_admin -c "drop database if exists $work with (force)" > /dev/null; return 1; }
  done
  clone_admin -c "alter database $work rename to $tpl" -c "alter database $tpl allow_connections false" > /dev/null
}

# The newest valid template older than a version, as "<name> <version>"; nothing if there is none.
clone_base_template() {
  local name number best="" names
  # A failed query is an error, not "no template": that would send the caller to a reset.
  names="$(clone_admin -c "select datname from pg_database where datname like 'tpl\_%' order by 1")" || return 1
  for name in $names; do
    number="${name#tpl_}"
    number="${number%%_*}"
    [ "$number" \< "$1" ] || continue
    [ "$(clone_template_name "$number")" = "$name" ] || continue
    best="$name $number"
  done
  echo "$best"
}

# A template of an older build of the same version, with other migrations, is no use any more.
clone_drop_stale() {
  local old
  for old in $(clone_admin -c "select datname from pg_database where datname like 'tpl\_$1\_%' and datname <> '$2'"); do
    clone_admin -c "drop database if exists $old with (force)" > /dev/null
  done
}

clone_prepare_many() {
  local before tpl base base_version reset=0
  clone_check_local
  clone_lock
  for before in $(printf '%s\n' "$@" | sort -u); do
    tpl="$(clone_template_name "$before")"
    clone_template_exists "$tpl" && continue
    # A build interrupted by a signal may have left `postgres` closed to new sessions.
    clone_admin -c "alter database postgres allow_connections true" > /dev/null \
      || { clone_unlock; clone_fail "could not reopen postgres"; }
    base="$(clone_base_template "$before")" || { clone_unlock; clone_fail "could not list the templates"; }
    if [ -n "$base" ]; then
      base_version="${base#* }"
      clone_build_from_template "${base% *}" "$base_version" "$before" "$tpl" \
        || { clone_unlock; clone_fail "could not build the template for $before"; }
    else
      "$CLONE_CLI" db reset --version "$before" > /dev/null 2>&1 || { clone_unlock; clone_fail "reset to $before"; }
      reset=1
      clone_build_from_postgres "$tpl" || { clone_unlock; clone_fail "could not build the template for $before"; }
    fi
    clone_drop_stale "$before" "$tpl"
  done
  # A reset left `postgres` at an older version: it goes on to the latest one, without another reset.
  if [ $reset -eq 1 ]; then
    "$CLONE_CLI" migration up --local > /dev/null 2>&1 || { clone_unlock; clone_fail "could not bring postgres to the latest migration"; }
  fi
  clone_unlock
}

clone_drop_db() {
  clone_admin -c "drop database if exists $CLONE_DB with (force)" > /dev/null
}

clone_cleanup() {
  clone_drop_db || true
}

# clone_init <test name> <version before the migration>
clone_init() {
  CLONE_DB="up_$1"
  clone_prepare_many "$2"
  CLONE_TPL="$(clone_template_name "$2")"
  # Removed when the test ends, also when it fails; a leftover of an earlier run goes now.
  trap clone_cleanup EXIT
  clone_drop_db
}

# The database as it was before the migration, with no data from the test.
clone_fresh() {
  local status=0
  clone_lock
  clone_admin -c "drop database if exists $CLONE_DB with (force)" -c "create database $CLONE_DB template $CLONE_TPL owner postgres" > /dev/null || status=1
  clone_unlock
  [ $status -eq 0 ] || clone_fail "could not clone $CLONE_TPL"
}

clone_sql() {
  docker exec -i "$SUPABASE_DB_CONTAINER" psql -U postgres -d "$CLONE_DB" -v ON_ERROR_STOP=1 -qtA
}

clone_migrate() {
  "$CLONE_CLI" migration up --db-url "postgresql://postgres:postgres@127.0.0.1:$SUPABASE_DB_PORT/$CLONE_DB" 2>&1
}
