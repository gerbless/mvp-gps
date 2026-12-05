import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "../../proxy";

type Write = { name: string; value: string; options: object };
type Adapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (writes: Write[], headers?: Record<string, string>) => void;
};

const getUser = vi.hoisted(() => vi.fn());
const createServerClient = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient }));

const NAME = "sb-ref-auth-token";
const NO_CACHE = { "Cache-Control": "private, no-store", Expires: "0", Pragma: "no-cache" };
const renewed: Write = { name: NAME, value: "new", options: { path: "/" } };
const removed: Write = { name: NAME, value: "", options: { path: "/", maxAge: 0 } };
const user = { data: { user: { id: "user-1" } }, error: null };
const gone = { data: { user: null }, error: { name: "AuthSessionMissingError", status: 400 } };
const down = { data: { user: null }, error: { name: "AuthRetryableFetchError", status: 503 } };
const limited = { data: { user: null }, error: { name: "AuthApiError", status: 429 } };

let adapter: Adapter;
// What the auth library does inside getUser: write cookies, then answer.
function auth(answer: object, ...batches: Write[][]) {
  getUser.mockImplementation(async () => {
    for (const batch of batches) adapter.setAll(batch, NO_CACHE);
    return answer;
  });
}
function request(path: string, cookie = `${NAME}=old; theme=dark`, method = "GET") {
  return new NextRequest(`https://app.test${path}`, { method, headers: cookie ? { cookie } : {} });
}
// The cookies the page that renders next will see.
const forwarded = (response: Response) => response.headers.get("x-middleware-request-cookie");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  createServerClient.mockImplementation((_url, _key, options) => {
    adapter = options.cookies;
    return { auth: { getUser } };
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("proxy without a session", () => {
  it.each(["", "theme=dark", "sb-ref-auth-token-code-verifier=abc"])(
    "does not ask Auth or write cookies (%j)",
    async (cookie) => {
      const response = await proxy(request("/ops", cookie));

      expect(createServerClient).not.toHaveBeenCalled();
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get("location")).toBeNull();
    },
  );
});

describe("proxy with a session", () => {
  it("hands a renewed session to the page and the browser, uncacheable", async () => {
    auth(user, [renewed]);

    const response = await proxy(request("/ops"));

    expect(response.headers.getSetCookie().join()).toContain(`${NAME}=new`);
    expect(forwarded(response)).toContain(`${NAME}=new`);
    expect(forwarded(response)).toContain("theme=dark");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });

  it("leaves a current session alone", async () => {
    auth(user);

    const response = await proxy(request("/ops"));

    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("location")).toBeNull();
  });

  it("shows the library its own pending writes", async () => {
    let seen: unknown;
    getUser.mockImplementation(async () => {
      adapter.setAll([{ name: `${NAME}.1`, value: "chunk", options: {} }], NO_CACHE);
      seen = adapter.getAll().map((cookie) => cookie.name);
      return user;
    });

    await proxy(request("/ops"));

    expect(seen).toContain(`${NAME}.1`);
  });

  it.each([
    "/ops",
    "/ops/users/new",
    "/cliente/profile",
    "/conductor",
    "/auth/change-password",
    "/auth/set-password",
  ])("sends an ended session from %s to the login page with a notice", async (path) => {
    auth(gone, [removed]);

    const response = await proxy(request(path));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.test/login?error=expired");
    expect(response.headers.getSetCookie().join()).toMatch(new RegExp(`${NAME}=;`));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each(["/", "/login", "/opsx"])("only clears the cookies on %s", async (path) => {
    auth(gone, [removed]);

    const response = await proxy(request(path));

    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.getSetCookie().join()).toMatch(new RegExp(`${NAME}=;`));
    expect(forwarded(response)).not.toContain(NAME);
  });

  it("lets a submitted form reach its action without the ended session", async () => {
    auth(gone, [removed]);

    const response = await proxy(request("/ops/profile", undefined, "POST"));

    expect(response.headers.get("location")).toBeNull();
    expect(forwarded(response)).not.toContain(NAME);
  });

  it.each([
    ["an outage", down],
    ["a rate limit", limited],
  ])("keeps the session during %s", async (_name, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth(answer, [removed]);

    const response = await proxy(request("/ops"));

    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("location")).toBeNull();
  });

  it("keeps a session renewed just before the service failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth(down, [renewed]);

    const response = await proxy(request("/ops"));

    expect(response.headers.getSetCookie().join()).toContain(`${NAME}=new`);
  });

  it("treats a session replaced by fewer chunks as renewed", async () => {
    auth(user, [renewed, { ...removed, name: `${NAME}.0` }]);

    const response = await proxy(request("/ops", `${NAME}.0=old`));

    expect(response.headers.get("location")).toBeNull();
    expect(forwarded(response)).toBe(`${NAME}=new`);
  });
});

describe("proxy matcher", () => {
  const runsOn = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it.each(["/", "/login", "/ops", "/cliente/profile", "/auth/change-password"])(
    "runs on %s",
    (url) => expect(runsOn(url)).toBe(true),
  );

  // The invitation link creates its own session; an older one must not be written over it.
  it.each(["/auth/confirm", "/_next/static/chunk.js", "/_next/image", "/favicon.ico", "/logo.svg"])(
    "skips %s",
    (url) => expect(runsOn(url)).toBe(false),
  );
});
