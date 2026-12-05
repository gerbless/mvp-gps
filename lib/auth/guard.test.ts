import { afterEach, describe, expect, it, vi } from "vitest";
import { requireRole } from "./guard";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const row = { full_name: "Ana", role: "cliente", client_id: "client-1", active: true };
function signedIn(result: object = { data: row, error: null, status: 200 }) {
  getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "ana@example.com" } } });
  maybeSingle.mockResolvedValue(result);
}

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("requireRole", () => {
  it("lets the matching role in with its profile", async () => {
    signedIn();

    const access = await requireRole("cliente");

    expect(access).toMatchObject({
      status: "ok",
      user: { email: "ana@example.com" },
      profile: { fullName: "Ana", role: "cliente" },
    });
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(requireRole("cliente")).rejects.toThrow("redirect:/login");
  });

  it.each([
    { data: { ...row, role: "conductor" }, error: null, status: 200 },
    { data: { ...row, active: false }, error: null, status: 200 },
    { data: null, error: null, status: 200 },
  ])("sends anyone without that active role out of the area (%#)", async (result) => {
    signedIn(result);

    await expect(requireRole("cliente")).rejects.toThrow(/^redirect:\/$/);
  });

  it("reports an unreadable user without treating it as signed out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    });

    expect(await requireRole("cliente")).toEqual({ status: "unavailable" });
  });

  it("reports an unreadable profile without redirecting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn({ data: null, error: { code: "PGRST000" }, status: 503 });

    expect(await requireRole("cliente")).toEqual({ status: "unavailable" });
  });
});
