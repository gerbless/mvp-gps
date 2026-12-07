import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const root = new URL("..", import.meta.url).pathname;
const report = join(root, "supabase/tests/lib/report.sh");
const runAll = readFileSync(join(root, "supabase/tests/run-all.sh"), "utf8");

let logs: string;

beforeEach(() => {
  logs = mkdtempSync(join(tmpdir(), "report-test-"));
});

afterEach(() => {
  rmSync(logs, { recursive: true, force: true });
});

const log = (name: string, text: string) => writeFileSync(join(logs, `${name}.log`), text);

// What failure_logs prints for these failures, with CI set to the given value (unset when null).
function print(failures: string[], ci: string | null = "true") {
  const env = { ...process.env };
  delete env.CI;
  if (ci !== null) env.CI = ci;
  return execFileSync(
    "bash",
    ["-c", 'source "$1"; shift; failure_logs "$@"', "bash", report, logs, ...failures],
    { env, encoding: "utf8" },
  );
}

describe("the logs of the tests that failed", () => {
  it("prints the whole log of a failed test under its name in CI", () => {
    log("rls_test.sql", "first line\nERROR: the real cause\nCONTEXT: line 40\n");

    const out = print(["rls_test.sql: ERROR: the real cause"]);

    expect(out).toContain("rls_test.sql");
    expect(out).toContain("first line\nERROR: the real cause\nCONTEXT: line 40\n");
  });

  it("prints each failed test, each with its own log and in the order given", () => {
    log("a_test.sql", "log of a\n");
    log("b_concurrency_test.sh", "log of b\n");

    const out = print(["a_test.sql: x", "b_concurrency_test.sh: y"]);

    expect(out.indexOf("log of a")).toBeGreaterThanOrEqual(0);
    expect(out.indexOf("log of a")).toBeLessThan(out.indexOf("log of b"));
    expect(out.match(/a_test\.sql/g)!.length).toBeGreaterThanOrEqual(1);
  });

  it("does not print the log of a test that passed", () => {
    log("fails_test.sql", "the failing log\n");
    log("passes_test.sql", "the passing log\n");

    const out = print(["fails_test.sql: x"]);

    expect(out).toContain("the failing log");
    expect(out).not.toContain("the passing log");
  });

  it("prints nothing outside CI", () => {
    log("rls_test.sql", "the log\n");

    expect(print(["rls_test.sql: x"], null)).toBe("");
  });

  it("prints nothing when CI is empty", () => {
    log("rls_test.sql", "the log\n");

    expect(print(["rls_test.sql: x"], "")).toBe("");
  });

  it("prints nothing when nothing failed", () => {
    log("rls_test.sql", "the log\n");

    expect(print([])).toBe("");
  });

  it("skips a failure that has no log of its own", () => {
    log("rls_test.sql", "the log\n");

    const out = print(["templates: could not build the databases", "rls_test.sql: x"]);

    expect(out).toContain("the log");
    expect(out).not.toContain("templates");
  });

  it("keeps going when a log is empty", () => {
    log("empty_test.sql", "");
    log("next_test.sql", "after the empty one\n");

    expect(print(["empty_test.sql: x", "next_test.sql: y"])).toContain("after the empty one");
  });
});

describe("run-all.sh", () => {
  it("loads the report helper", () => {
    expect(runAll).toMatch(/^source "\$tests\/lib\/report\.sh"$/m);
  });

  it("shows the logs of the failures before the summary of failures", () => {
    const call = runAll.indexOf('failure_logs "$output" "${failures[@]}"');
    const summary = runAll.indexOf('echo "FAILED:"');

    expect(call).toBeGreaterThan(0);
    expect(summary).toBeGreaterThan(call);
  });

  it("shows them only when something failed", () => {
    expect(runAll).toMatch(/if \[ \$\{#failures\[@\]\} -gt 0 \]; then\n(.*\n)*?\s*failure_logs/);
  });
});

// The real run-all.sh on a directory of fake tests and a fake `docker`: no database is needed.
describe("run-all.sh with failing tests", () => {
  const files = {
    "failing_test.sql": "-- FAILME\n",
    "passing_test.sql": "-- fine\n",
    "state_machine_test.sql": "-- fine\n",
    "failing_concurrency_test.sh": 'echo "the concurrency log line"\nexit 1\n',
    "clone_test.sh": 'echo "ALL FAKE PASSED"\n',
  };
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "run-all-test-"));
    mkdirSync(join(dir, "tests/lib"), { recursive: true });
    mkdirSync(join(dir, "bin"));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "tests", name), text);
    for (const lib of ["clone.sh", "report.sh"]) {
      copyFileSync(join(root, "supabase/tests/lib", lib), join(dir, "tests/lib", lib));
    }
    // The database container: a script with the FAILME marker fails with an error, any other passes.
    writeFileSync(
      join(dir, "bin/docker"),
      '#!/bin/sh\nif grep -q FAILME; then echo "ERROR: the SQL log line"; exit 1; fi\necho "ALL FAKE PASSED"\n',
    );
    chmodSync(join(dir, "bin/docker"), 0o755);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function run(ci: string | null) {
    const env: NodeJS.ProcessEnv = { ...process.env };
    env.RUN_ALL_TESTS_DIR = join(dir, "tests");
    env.PATH = `${join(dir, "bin")}:${process.env.PATH}`;
    delete env.CI;
    if (ci !== null) env.CI = ci;
    const result = spawnSync("bash", [join(root, "supabase/tests/run-all.sh"), "--no-reset"], {
      env,
      encoding: "utf8",
    });
    return { status: result.status, out: result.stdout + result.stderr };
  }

  it("shows the log of every failed test in CI, under the name the summary uses", () => {
    const { status, out } = run("true");

    expect(status).not.toBe(0);
    expect(out).toContain("===== failing_test.sql =====\nERROR: the SQL log line");
    expect(out).toContain("===== failing_concurrency_test.sh =====\nthe concurrency log line");
    expect(out).toMatch(/FAILED:\n(.*\n)*? {2}failing_test\.sql: /);
    expect(out).toMatch(/FAILED:\n(.*\n)*? {2}failing_concurrency_test\.sh: /);
    // The test that must end with a number of errors, not a closing line, fails by that rule.
    expect(out).toContain("===== state_machine_test.sql =====");
    expect(out).toMatch(/FAILED:\n(.*\n)*? {2}state_machine_test\.sql: 0 errors, 5 expected/);
    expect(out.indexOf("===== failing_test.sql")).toBeLessThan(out.indexOf("FAILED:"));
  });

  it("does not show the log of a test that passed", () => {
    expect(run("true").out).not.toContain("===== passing_test.sql");
  });

  it("shows no log outside CI, and still fails", () => {
    const { status, out } = run(null);

    expect(status).not.toBe(0);
    expect(out).not.toContain("=====");
    expect(out).toMatch(/FAILED:\n(.*\n)*? {2}failing_test\.sql: /);
  });
});
