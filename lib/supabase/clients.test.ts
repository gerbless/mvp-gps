import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient as createBrowser } from "./client";
import { createClient as createServer } from "./server";

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: vi.fn() }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Supabase clients without configuration", () => {
  it("the browser client names the missing variable", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");

    expect(() => createBrowser()).toThrow("NEXT_PUBLIC_SUPABASE_URL");
  });

  it("the server client names the missing variable", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    await expect(createServer()).rejects.toThrow("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });
});
