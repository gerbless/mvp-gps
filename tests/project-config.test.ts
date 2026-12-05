import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

function readJson(path: string) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

describe("Next.js configuration", () => {
  it("does not let Next.js inject agent instructions into AGENTS.md", () => {
    expect(nextConfig.agentRules).toBe(false);
    expect(nextConfig.experimental?.agentUpgrade).toBe(false);
  });
});

describe("Node.js requirement", () => {
  const minimumMajor = (range: string) => Number(/\d+/.exec(range)?.[0]);

  it("is at least what the Supabase client demands", () => {
    const project = readJson("../package.json").engines.node;
    const supabase = readJson("../node_modules/@supabase/supabase-js/package.json").engines.node;

    expect(minimumMajor(project)).toBeGreaterThanOrEqual(minimumMajor(supabase));
  });

  it("pins the major version so deployments match development", () => {
    expect(readJson("../package.json").engines.node).toBe("24.x");
  });
});

describe("Vercel configuration", () => {
  it("runs functions next to the database in São Paulo", () => {
    expect(readJson("../vercel.json").regions).toEqual(["gru1"]);
  });
});
