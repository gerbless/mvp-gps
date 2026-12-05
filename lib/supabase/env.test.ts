import { describe, expect, it } from "vitest";
import { readSupabaseEnv } from "./env";

const url = "https://example.supabase.co";
const anonKey = "public-key";

describe("readSupabaseEnv", () => {
  it("returns the url and public key when both are defined", () => {
    expect(readSupabaseEnv({ url, anonKey })).toEqual({ url, anonKey });
  });

  it.each([undefined, "", "   "])("names the url variable when its value is %o", (value) => {
    expect(() => readSupabaseEnv({ url: value, anonKey })).toThrow("NEXT_PUBLIC_SUPABASE_URL");
  });

  it.each([undefined, "", "   "])("names the key variable when its value is %o", (value) => {
    expect(() => readSupabaseEnv({ url, anonKey: value })).toThrow("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });
});
