#!/usr/bin/env bash
# The whole local regression (MVP-73): the SQL tests, the concurrency tests and the upgrade tests, with
# the time of each phase. The upgrade tests run at the same time, each on its own cloned database.
# Local database only. It resets it first and leaves it at the latest migration.
#
#   bash supabase/tests/run-all.sh             everything
#   bash supabase/tests/run-all.sh --no-reset  everything, from the database as it is
set -uo pipefail

cd "$(dirname "$0")/../.."
container="${SUPABASE_DB_CONTAINER:-supabase_db_mvp-gps}"
cli="node_modules/.bin/supabase"
# RUN_ALL_TESTS_DIR points the runner at another directory of tests: its own tests use it, with a fake docker.
tests="${RUN_ALL_TESTS_DIR:-supabase/tests}"
output="$(mktemp -d)"
trap 'rm -rf "$output"' EXIT
# shellcheck source=lib/report.sh
source "$tests/lib/report.sh"

# Tests whose output has a number of expected errors instead of a closing line.
expected_errors="state_machine_test.sql=5"

failures=()
names=()
times=()

# last_line <file>: the last line that says something.
last_line() {
  grep -v '^[[:space:]]*$' "$1" | tail -1
}

record() {
  names+=("$1")
  times+=("$2")
}

# sql_test <file>: it passes with its closing line and no error, or with its expected errors.
sql_test() {
  local file="$1" name log errors want
  name="$(basename "$file")"
  log="$output/$name.log"
  docker exec -i "$container" psql -q -U postgres -d postgres < "$file" > "$log" 2>&1
  errors="$(grep -c '^ERROR' "$log")"
  want="$(echo "$expected_errors" | tr ' ' '\n' | grep "^$name=" | cut -d= -f2)"
  if [ -n "$want" ]; then
    [ "$errors" = "$want" ] && return 0
    failures+=("$name: $errors errors, $want expected")
    return 1
  fi
  if [ "$errors" = "0" ] && grep -q '^ALL .* PASSED' "$log"; then
    return 0
  fi
  failures+=("$name: $(grep -m1 -E '^(ERROR|psql:|FAIL)' "$log" || last_line "$log")")
  return 1
}

# script_test <file> <log>: a script passes with its closing line.
script_test() {
  local file="$1" log="$2"
  # Its exit code and its closing line: a cleanup can print notices after that line.
  if bash "$file" > "$log" 2>&1 && grep -q '^ALL .* PASSED$' "$log"; then
    return 0
  fi
  failures+=("$(basename "$file"): $(grep -m1 '^FAILED' "$log" || grep -v NOTICE "$log" | grep -v '^[[:space:]]*$' | tail -1)")
  return 1
}

if [ "${1:-}" != "--no-reset" ]; then
  SECONDS=0
  "$cli" db reset > /dev/null 2>&1 || { echo "FAILED: db reset" >&2; exit 1; }
  record "reset" "$SECONDS"
fi

SECONDS=0
for file in "$tests"/*_test.sql; do
  # It leaves data behind that the concurrency tests do not accept: it runs after them.
  [ "$(basename "$file")" = "state_machine_test.sql" ] && continue
  sql_test "$file" && echo "ok    $(basename "$file")" || echo "FAIL  $(basename "$file")"
done
record "SQL tests" "$SECONDS"

SECONDS=0
for file in "$tests"/*_concurrency_test.sh; do
  script_test "$file" "$output/$(basename "$file").log" && echo "ok    $(basename "$file")" || echo "FAIL  $(basename "$file")"
done
sql_test "$tests/state_machine_test.sql" && echo "ok    state_machine_test.sql" || echo "FAIL  state_machine_test.sql"
record "concurrency tests" "$SECONDS"

# The helper that clones databases resets `postgres` itself, so it runs before the upgrade tests.
SECONDS=0
script_test "$tests/clone_test.sh" "$output/clone_test.sh.log" && echo "ok    clone_test.sh" || echo "FAIL  clone_test.sh"
record "clone helper test" "$SECONDS"

# The databases before each migration are built first, one after the other: building resets `postgres`.
SECONDS=0
# shellcheck source=lib/clone.sh
source "$tests/lib/clone.sh"
versions="$(grep -h '^before=' "$tests"/*_upgrade_test.sh | cut -d'"' -f2 | sort -u)"
upgrade_scripts=$(ls "$tests"/*_upgrade_test.sh | wc -l)
templates_ready=1
# Every script must name its version, or its database would be built inside the parallel phase.
if [ "$(grep -h '^before=' "$tests"/*_upgrade_test.sh | wc -l)" -ne "$upgrade_scripts" ] || [ -z "$versions" ]; then
  failures+=("templates: an upgrade test has no before=\"<version>\" line")
  templates_ready=0
# shellcheck disable=SC2086
elif ! (clone_prepare_many $versions); then
  failures+=("templates: could not build the databases before each migration")
  templates_ready=0
fi
record "upgrade templates" "$SECONDS"

SECONDS=0
pids=()
files=()
for file in "$tests"/*_upgrade_test.sh; do
  # Without its templates each script would build them at the same time as the others.
  [ $templates_ready -eq 1 ] || break
  files+=("$file")
  script_test "$file" "$output/$(basename "$file").log" &
  pids+=($!)
done
# A background job cannot add to this shell's lists: its result is read from its exit status.
for i in "${!pids[@]}"; do
  if wait "${pids[$i]}"; then
    echo "ok    $(basename "${files[$i]}")"
  else
    echo "FAIL  $(basename "${files[$i]}")"
    failures+=("$(basename "${files[$i]}"): $(last_line "$output/$(basename "${files[$i]}").log")")
  fi
done
record "upgrade tests (parallel)" "$SECONDS"

echo
total=0
for i in "${!names[@]}"; do
  printf '%-28s %5ss\n' "${names[$i]}" "${times[$i]}"
  total=$((total + times[i]))
done
printf '%-28s %5ss\n' "total" "$total"

if [ ${#failures[@]} -gt 0 ]; then
  failure_logs "$output" "${failures[@]}"
  echo
  echo "FAILED:"
  printf '  %s\n' "${failures[@]}"
  exit 1
fi
echo
echo "ALL REGRESSION CHECKS PASSED"
