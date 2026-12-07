import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = () => readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

// The text of one job: from its header (two spaces, under `jobs:`) to the next job or the end.
const job = (name: string) => {
  const match = read().match(new RegExp(`^ {2}${name}:\\n((?: {4}.*\\n|\\n)*)`, "m"));
  if (!match) throw new Error(`The workflow has no job ${name}`);
  return match[1];
};

const jobNames = () =>
  [
    ...read()
      .split(/^jobs:$/m)[1]
      .matchAll(/^ {2}([a-z][\w-]*):$/gm),
  ].map((match) => match[1]);

const runCommands = (text: string) =>
  [...text.matchAll(/^\s*(?:- )?run: (.+)$/gm)].map((match) => match[1]);

describe("Continuous integration workflow", () => {
  it("runs on every pull request and on pushes to main", () => {
    expect(read()).toMatch(
      /^on:\n {2}pull_request:\n(?: {4}#.*\n)* {4}types: \[opened, synchronize, reopened, edited\]\n {2}push:\n {4}branches: \[main\]\n/m,
    );
    expect(read()).not.toContain("pull_request_target");
  });

  it("has one job for the application and one for the database, side by side", () => {
    expect(jobNames()).toEqual(["checks", "database"]);
    expect(read()).not.toMatch(/^\s+needs:/m);
  });

  it("installs from the lockfile and then runs the five checks", () => {
    expect(runCommands(job("checks"))).toEqual([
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
    expect(read()).not.toMatch(/^\s*(- )?shell:/m);
    expect(read()).not.toMatch(/^ {6,}(- )?if:/m);
  });

  it("skips both jobs only for a pull request titled docs( and never on a push", () => {
    const condition =
      "if: github.event_name != 'pull_request' || !startsWith(github.event.pull_request.title, 'docs(')";

    expect(read().match(/^ {4}if: .*$/gm)).toEqual([`    ${condition}`, `    ${condition}`]);
    expect(job("checks")).toContain(`    ${condition}\n`);
    expect(job("database")).toContain(`    ${condition}\n`);
  });

  it("only reads the repository and uses no secrets", () => {
    expect(read()).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(read().match(/permissions:/g)).toHaveLength(1);
    expect(read()).not.toMatch(/\$\{\{[^}]*\bsecrets\b/);
  });

  it("does not keep the repository token in any job", () => {
    const checkouts = read().match(/uses: actions\/checkout@/g) ?? [];

    expect(checkouts).toHaveLength(2);
    expect(read().match(/persist-credentials: false/g)).toHaveLength(checkouts.length);
  });

  it("builds with placeholder Supabase values", () => {
    expect(job("checks")).toContain("NEXT_PUBLIC_SUPABASE_URL: http://127.0.0.1:54321\n");
    expect(job("checks")).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY: ci-placeholder-anon-key\n");
    expect(read()).not.toContain("supabase.co");
  });

  it("pins every action to a commit", () => {
    const actions = [...read().matchAll(/uses: (\S+)/g)].map((match) => match[1]);

    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}$/);
  });

  it("takes the Node and pnpm versions from package.json", () => {
    expect(read().match(/node-version-file: package.json/g)).toHaveLength(2);
    expect(read()).not.toMatch(/^\s*(node-)?version:/m);
  });
});

describe("The database job", () => {
  it("starts the local Supabase and runs the whole regression with its one script", () => {
    const commands = runCommands(job("database"));

    expect(commands[0]).toBe("pnpm install --frozen-lockfile");
    expect(commands.filter((command) => /\bsupabase start\b/.test(command))).toHaveLength(1);
    expect(commands.at(-1)).toBe("bash supabase/tests/run-all.sh");
  });

  it("starts Supabase before it runs the tests", () => {
    const commands = runCommands(job("database"));

    expect(commands.findIndex((command) => /\bsupabase start\b/.test(command))).toBeLessThan(
      commands.indexOf("bash supabase/tests/run-all.sh"),
    );
  });

  it("uses the Supabase CLI that package.json pins", () => {
    const commands = runCommands(job("database")).filter((command) => /\bsupabase\b/.test(command));

    for (const command of commands) {
      if (command.startsWith("bash ")) continue;
      expect(command).toMatch(/^pnpm exec supabase /);
    }
  });

  it("names no test: a new one in supabase/tests runs without editing the workflow", () => {
    expect(job("database")).not.toMatch(/_test\.(sql|sh)/);
    expect(job("database")).not.toMatch(/\bpsql\b/);
    expect(
      runCommands(job("database")).filter((command) => /supabase\/tests/.test(command)),
    ).toEqual(["bash supabase/tests/run-all.sh"]);
  });

  it("never reaches the remote project: no link, no remote, no project secrets", () => {
    expect(job("database")).not.toMatch(/--(remote|linked)\b/);
    expect(job("database")).not.toMatch(/\b(link|login|db push|functions deploy)\b/);
    expect(job("database")).not.toMatch(
      /\b(SUPABASE_ACCESS_TOKEN|SUPABASE_DB_URL|SUPABASE_DB_PASSWORD)\b/,
    );
    expect(job("database")).not.toContain("env:");
  });

  it("is cut after 30 minutes", () => {
    expect(job("database")).toMatch(/^ {4}timeout-minutes: 30$/m);
  });

  it("runs on a runner that has Docker", () => {
    expect(job("database")).toMatch(/^ {4}runs-on: ubuntu-latest$/m);
  });
});
