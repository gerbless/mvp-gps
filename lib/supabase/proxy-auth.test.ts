// The proxy against the real auth library, with only the network replaced.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSession } from "./proxy";

const NAME = "sb-ref-auth-token";
const network = vi.fn();

function expiredRequest() {
  const session = {
    access_token: "old-access",
    refresh_token: "old-refresh",
    token_type: "bearer",
    expires_at: Math.floor(Date.now() / 1000) - 60,
    user: { id: "user-1" },
  };
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  return new NextRequest("https://app.test/ops", { headers: { cookie: `${NAME}=${value}` } });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  vi.stubGlobal("fetch", network);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("proxy with the auth library", () => {
  it.each([
    ["is unreachable", () => Promise.reject(new TypeError("fetch failed"))],
    ["answers 503", () => Promise.resolve(new Response("{}", { status: 503 }))],
    ["limits requests", () => Promise.resolve(new Response("{}", { status: 429 }))],
  ])("tries once and keeps the session when Auth %s", async (_name, answer) => {
    network.mockImplementation(answer);

    const response = await updateSession(expiredRequest());

    // The page tries again on its own: retrying here too would double the wait.
    expect(network).toHaveBeenCalledTimes(1);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("location")).toBeNull();
  });

  it("stops waiting for an Auth that does not answer and keeps the session", async () => {
    vi.useFakeTimers();
    network.mockImplementation(
      (_input, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        }),
    );

    let response: Response | undefined;
    void updateSession(expiredRequest()).then((result) => (response = result));
    await vi.advanceTimersByTimeAsync(5000);

    expect(response?.headers.getSetCookie()).toEqual([]);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a concurrent refresh", 409, { code: 409, error_code: "conflict", msg: "locked" }],
    ["a timed out request", 408, { message: "timeout" }],
    ["a gateway rejecting the key", 401, { message: "Invalid API key" }],
    ["a gateway without the route", 404, { message: "no Route matched" }],
  ])("keeps the session after %s", async (_name, status, body) => {
    network.mockResolvedValue(Response.json(body, { status }));

    const response = await updateSession(expiredRequest());

    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("location")).toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      "Auth service failure",
      expect.objectContaining({ operation: "refresh-session", status }),
    );
  });

  it("stops waiting for an answer that never finishes", async () => {
    vi.useFakeTimers();
    network.mockImplementation((_input, init: RequestInit) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(stream) {
              init.signal?.addEventListener("abort", () =>
                stream.error(new DOMException("", "AbortError")),
              );
            },
          }),
        ),
      ),
    );

    let response: Response | undefined;
    void updateSession(expiredRequest()).then((result) => (response = result));
    await vi.advanceTimersByTimeAsync(5000);

    expect(response?.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["in the body", { code: 400, error_code: "refresh_token_not_found", msg: "no" }, {}],
    [
      "in the versioned answer",
      { code: "refresh_token_not_found", message: "no" },
      { "x-supabase-api-version": "2024-01-01" },
    ],
  ])("ends a session whose refresh token Auth rejects, code %s", async (_name, body, headers) => {
    network.mockResolvedValue(Response.json(body, { status: 400, headers }));

    const response = await updateSession(expiredRequest());

    expect(response.headers.get("location")).toBe("https://app.test/login?error=expired");
    expect(response.headers.getSetCookie().join()).toMatch(new RegExp(`${NAME}=;`));
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
