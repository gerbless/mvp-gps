// The server client against the real auth library: forms sent while Auth cannot answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "./server";

const NAME = "sb-ref-auth-token";
const store = vi.hoisted(() => ({ getAll: vi.fn(), set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => store }));

const json = (status: number, body: object) => () => Response.json(body, { status });
const rejected = json(400, { code: 400, error_code: "refresh_token_not_found", msg: "no" });
const limited = json(429, { code: 429, error_code: "over_request_rate_limit", msg: "x" });

const removals = () => store.set.mock.calls.filter(([name, value]) => name === NAME && !value);
// The library writes its cookies after answering.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  const session = {
    access_token: "old-access",
    refresh_token: "old-refresh",
    token_type: "bearer",
    expires_at: Math.floor(Date.now() / 1000) - 60,
    user: { id: "user-1" },
  };
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  store.getAll.mockReturnValue([{ name: NAME, value }]);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("server client in an action", () => {
  it.each([
    ["a timed out request", json(408, { code: 408, error_code: "request_timeout" })],
    ["a concurrent refresh", json(409, { code: 409, error_code: "conflict" })],
    ["a rate limit", limited],
    ["a gateway rejecting the key", json(401, { message: "Invalid API key" })],
    ["a gateway without the route", json(404, { message: "no Route matched" })],
    ["a firewall page", () => new Response("<html/>", { status: 403 })],
  ])("keeps the session cookies after %s", async (_name, answer) => {
    vi.stubGlobal("fetch", vi.fn(async () => answer()));

    const supabase = await createClient();
    await supabase.auth.getUser();
    await settle();

    expect(removals()).toEqual([]);
  });

  it("removes a session that Auth rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => rejected()));

    const supabase = await createClient();
    await supabase.auth.getUser();
    await settle();

    expect(removals()).toHaveLength(1);
  });

  it("removes the session when signing out, whatever Auth answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => limited()));

    const supabase = await createClient({ endingSession: true });
    await supabase.auth.signOut({ scope: "local" });
    await settle();

    expect(removals().length).toBeGreaterThan(0);
  });
});
