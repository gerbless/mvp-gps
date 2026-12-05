import { afterEach, describe, expect, it, vi } from "vitest";

const requestCookies = [{ name: "sb-token", value: "abc" }];
const setCookie = vi.fn();
const createServerClient = vi.fn((...args: unknown[]) => ({ args }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => requestCookies, set: setCookie }),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));

type CookieAdapter = {
  cookies: {
    getAll: () => unknown;
    setAll: (items: { name: string; value: string; options: object }[]) => void;
  };
};

async function buildClient() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  const { createClient } = await import("./server");
  await createClient();
  const [url, key, options] = createServerClient.mock.lastCall as unknown[];
  return { url, key, adapter: (options as CookieAdapter).cookies };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("server createClient", () => {
  it("uses the environment configuration and reads the request cookies", async () => {
    const { url, key, adapter } = await buildClient();

    expect(url).toBe("https://example.supabase.co");
    expect(key).toBe("public-key");
    expect(adapter.getAll()).toEqual(requestCookies);
  });

  it("writes session cookies", async () => {
    const { adapter } = await buildClient();

    adapter.setAll([{ name: "sb-token", value: "new", options: { path: "/" } }]);

    expect(setCookie).toHaveBeenCalledWith("sb-token", "new", { path: "/" });
  });

  it("ignores writes where the framework forbids them, such as Server Components", async () => {
    const { adapter } = await buildClient();
    setCookie.mockImplementationOnce(() => {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler");
    });

    expect(() => adapter.setAll([{ name: "sb-token", value: "new", options: {} }])).not.toThrow();
  });

  it("propagates any other cookie write error", async () => {
    const { adapter } = await buildClient();
    setCookie.mockImplementationOnce(() => {
      throw new Error("Invalid cookie option");
    });

    expect(() => adapter.setAll([{ name: "sb-token", value: "new", options: {} }])).toThrow(
      "Invalid cookie option",
    );
  });
});
