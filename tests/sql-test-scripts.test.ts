import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIRECTORY = new URL("../supabase/tests/", import.meta.url);
const scripts = () => readdirSync(DIRECTORY).filter((name) => name.endsWith(".sh"));

describe("The shell scripts of the database tests", () => {
  it("have scripts to look at", () => {
    expect(scripts().length).toBeGreaterThan(10);
  });

  // `echo "$text" | grep -q …` under `set -o pipefail` fails when the text is larger than the pipe:
  // grep -q leaves at the first match, echo gets SIGPIPE and the whole pipeline counts as failed. It
  // only shows with a big output, as the one of a refused migration in the CI, so it looks like a
  // flaky test. A here-string has no pipe: `grep -q "…" <<<"$text"`.
  it("never pipe a variable into grep -q", () => {
    const offenders = scripts().flatMap((name) =>
      readFileSync(new URL(name, DIRECTORY), "utf8")
        .split("\n")
        .map((line, index) => ({ line, at: `${name}:${index + 1}` }))
        .filter(({ line }) => /\becho\s+"\$\{?\w+\}?"\s*\|\s*grep\s+-\w*q/.test(line))
        .map(({ at }) => at),
    );

    expect(offenders).toEqual([]);
  });
});
