import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = () => readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

const runCommands = () => [...read().matchAll(/^\s*(?:- )?run: (.+)$/gm)].map((match) => match[1]);

describe("Continuous integration workflow", () => {
  it("runs on every pull request and on pushes to main", () => {
    expect(read()).toMatch(/^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n/m);
    expect(read()).not.toContain("pull_request_target");
  });

  it("installs from the lockfile and then runs the five checks", () => {
    expect(runCommands()).toEqual([
      "pnpm install --frozen-lockfile",
      "pnpm lint",
      "pnpm format:check",
      "pnpm typecheck",
      "pnpm test",
      "pnpm build",
    ]);
  });

  it("does not let a failing check pass", () => {
    expect(read()).not.toContain("continue-on-error");
    expect(read()).not.toMatch(/^\s*(- )?(if|shell):/m);
  });

  it("only reads the repository and uses no secrets", () => {
    expect(read()).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(read().match(/permissions:/g)).toHaveLength(1);
    expect(read()).toContain("persist-credentials: false");
    expect(read()).not.toMatch(/\$\{\{[^}]*\bsecrets\b/);
  });

  it("builds with placeholder Supabase values", () => {
    expect(read()).toContain("NEXT_PUBLIC_SUPABASE_URL: http://127.0.0.1:54321\n");
    expect(read()).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY: ci-placeholder-anon-key\n");
    expect(read()).not.toContain("supabase.co");
  });

  it("pins every action to a commit", () => {
    const actions = [...read().matchAll(/uses: (\S+)/g)].map((match) => match[1]);

    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}$/);
  });

  it("takes the Node and pnpm versions from package.json", () => {
    expect(read()).toContain("node-version-file: package.json");
    expect(read()).not.toMatch(/^\s*(node-)?version:/m);
  });
});
