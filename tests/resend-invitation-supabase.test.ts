import { afterEach, describe, expect, it, vi } from "vitest";
import { createResendDeps } from "../supabase/functions/resend-invitation/supabase-deps";

type Admin = Parameters<typeof createResendDeps>[0];

const deps = (admin: object) => createResendDeps(admin as Admin, () => ({}) as never);
const mail = (error: object | null) => vi.fn(async () => ({ data: {}, error }));

afterEach(() => vi.restoreAllMocks());

describe("findAccess", () => {
  it("returns what the database knows about the account", async () => {
    const row = {
      email: "ana@example.com",
      confirmed: false,
      password_chosen: false,
      active: true,
    };
    const rpc = vi.fn(async () => ({ data: [row], error: null }));

    await expect(deps({ rpc }).findAccess("user-id")).resolves.toEqual(row);
    expect(rpc).toHaveBeenCalledWith("account_access", { p_user_id: "user-id" });
  });

  it("returns nothing for an account without profile", async () => {
    const rpc = vi.fn(async () => ({ data: [], error: null }));
    await expect(deps({ rpc }).findAccess("user-id")).resolves.toBeNull();
  });

  it("throws when the query fails", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "PGRST000" } }));
    await expect(deps({ rpc }).findAccess("user-id")).rejects.toBeTruthy();
  });
});

describe.each([
  ["invite", (send: object) => ({ auth: { admin: { inviteUserByEmail: send } } })],
  ["sendPasswordLink", (send: object) => ({ auth: { resetPasswordForEmail: send } })],
] as const)("%s", (name, admin) => {
  it("sends the mail", async () => {
    const send = mail(null);
    await expect(deps(admin(send))[name]("ana@example.com")).resolves.toBe("sent");
    expect(send).toHaveBeenCalledWith("ana@example.com");
  });

  it.each([
    [{ status: 429 }, "rate_limited"],
    [{ code: "email_exists", status: 422 }, "changed"],
  ])("reports %j", async (error, expected) => {
    await expect(deps(admin(mail(error)))[name]("ana@example.com")).resolves.toBe(expected);
  });

  it("throws any other failure", async () => {
    await expect(deps(admin(mail({ status: 500 })))[name]("ana@example.com")).rejects.toBeTruthy();
  });
});

describe("log", () => {
  it("leaves messages out", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    deps({}).log("invite", { code: "x", status: 500, message: "ana@example.com" });
    expect(log).toHaveBeenCalledWith("Resend failure", {
      operation: "invite",
      name: undefined,
      code: "x",
      status: 500,
    });
  });
});
