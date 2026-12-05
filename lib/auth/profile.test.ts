import { afterEach, describe, expect, it, vi } from "vitest";
import { readProfile } from "./profile";

const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
const client = { from } as unknown as Parameters<typeof readProfile>[0];

const row = { full_name: "Ana Pérez", role: "operaciones", client_id: null, active: true };

afterEach(() => vi.clearAllMocks());

describe("readProfile", () => {
  it("reads the person's own profile", async () => {
    maybeSingle.mockResolvedValue({ data: row, error: null, status: 200 });

    await expect(readProfile(client, "user-1")).resolves.toEqual({
      status: "ok",
      profile: { fullName: "Ana Pérez", role: "operaciones", clientId: null },
    });
    expect(from).toHaveBeenCalledWith("profiles");
    expect(eq).toHaveBeenCalledWith("id", "user-1");
  });

  it("reports an account without profile", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null, status: 200 });

    await expect(readProfile(client, "user-1")).resolves.toEqual({ status: "missing" });
  });

  it("gives a disabled profile no role", async () => {
    maybeSingle.mockResolvedValue({ data: { ...row, active: false }, error: null, status: 200 });

    await expect(readProfile(client, "user-1")).resolves.toEqual({ status: "inactive" });
  });

  it("does not read a failure as a missing role, and logs it without the message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    maybeSingle.mockResolvedValue({
      data: null,
      error: { code: "PGRST000", message: "ana@example.com" },
      status: 503,
    });

    await expect(readProfile(client, "user-1")).resolves.toEqual({ status: "unavailable" });
    expect(log.mock.calls).toEqual([
      ["Auth service failure", { operation: "read-profile", name: "PGRST000", status: 503 }],
    ]);
    log.mockRestore();
  });
});
