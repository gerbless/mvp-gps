import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
