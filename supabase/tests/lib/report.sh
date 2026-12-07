#!/usr/bin/env bash
# What run-all.sh shows about the tests that failed (MVP-72). Sourced, never run on its own.

# failure_logs <log directory> <failure>...: in CI, the whole log of each failed test, so the run can be
# read without the runner. A failure is "<test file>: <reason>"; the log of a test is "<directory>/<test file>.log".
# A failure with no log of its own (a step that is not a test) is skipped. Outside CI it prints nothing.
failure_logs() {
  local dir="$1" failure name log
  shift
  [ -n "${CI:-}" ] || return 0
  for failure in "$@"; do
    name="${failure%%:*}"
    log="$dir/$name.log"
    [ -f "$log" ] || continue
    echo
    echo "===== $name ====="
    cat "$log"
  done
  return 0
}
