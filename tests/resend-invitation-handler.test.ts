import { describe, expect, it, vi } from "vitest";
import { handleResend, type ResendDeps } from "../supabase/functions/resend-invitation/handler";

const USER_ID = "00000000-0000-0000-0000-000000000042";
const invited = {
  email: "ana@example.com",
  confirmed: false,
  password_chosen: false,
  active: true,
};

function deps(overrides: Partial<ResendDeps> = {}) {
  return {
    findCaller: vi.fn(async () => "operations" as const),
    findAccess: vi.fn(async (): Promise<typeof invited | null> => invited),
    invite: vi.fn(async (): Promise<"sent" | "rate_limited" | "changed"> => "sent"),
    sendPasswordLink: vi.fn(async (): Promise<"sent" | "rate_limited" | "changed"> => "sent"),
    log: vi.fn(),
    ...overrides,
  };
}

async function run(
  d = deps(),
  body: unknown = { userId: USER_ID },
  token: string | null = "caller-token",
  method = "POST",
) {
  const response = await handleResend(
    new Request("http://localhost/resend-invitation", {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: method === "POST" ? JSON.stringify(body) : undefined,
    }),
    d,
  );
  return { status: response.status, body: await response.json(), d };
}

function expectNoMail(d: ReturnType<typeof deps>) {
  expect(d.invite).not.toHaveBeenCalled();
  expect(d.sendPasswordLink).not.toHaveBeenCalled();
}

describe("resend invitation", () => {
  it("only accepts POST", async () => {
    const { status, d } = await run(deps(), undefined, "caller-token", "GET");
    expect(status).toBe(405);
    expectNoMail(d);
  });

  it("rejects a request without a token", async () => {
    const { status, d } = await run(deps(), { userId: USER_ID }, null);
    expect(status).toBe(401);
    expect(d.findCaller).not.toHaveBeenCalled();
    expectNoMail(d);
  });

  it.each([
    ["unauthenticated", 401],
    ["forbidden", 403],
  ] as const)("rejects a %s caller before reading any account", async (caller, expected) => {
    const { status, body, d } = await run(deps({ findCaller: vi.fn(async () => caller) }));
    expect([status, body]).toEqual([expected, { error: caller }]);
    expect(d.findAccess).not.toHaveBeenCalled();
    expectNoMail(d);
  });

  it.each([{}, { userId: "nope" }, null, "text"])("rejects the body %j", async (input) => {
    const { status, d } = await run(deps(), input);
    expect(status).toBe(422);
    expect(d.findAccess).not.toHaveBeenCalled();
    expectNoMail(d);
  });

  it.each([
    [null, 404, "unknown_user"],
    [{ ...invited, active: false }, 409, "inactive"],
    [{ ...invited, confirmed: true, password_chosen: true }, 409, "already_activated"],
  ])("sends no mail for %j", async (access, expected, error) => {
    const { status, body, d } = await run(deps({ findAccess: vi.fn(async () => access) }));
    expect([status, body]).toEqual([expected, { error }]);
    expectNoMail(d);
  });

  it("invites again an account that never opened its link", async () => {
    const { status, body, d } = await run();
    expect([status, body]).toEqual([200, { ok: true }]);
    expect(d.findAccess).toHaveBeenCalledWith(USER_ID);
    expect(d.invite).toHaveBeenCalledExactlyOnceWith("ana@example.com");
    expect(d.sendPasswordLink).not.toHaveBeenCalled();
  });

  it("sends a password link when the invitation was already opened", async () => {
    const { status, d } = await run(
      deps({ findAccess: vi.fn(async () => ({ ...invited, confirmed: true })) }),
    );
    expect(status).toBe(200);
    expect(d.sendPasswordLink).toHaveBeenCalledExactlyOnceWith("ana@example.com");
    expect(d.invite).not.toHaveBeenCalled();
  });

  it.each([
    ["rate_limited", 429],
    ["changed", 409],
  ] as const)("reports %s", async (answer, expected) => {
    const { status, body } = await run(deps({ invite: vi.fn(async () => answer) }));
    expect([status, body]).toEqual([expected, { error: answer }]);
  });

  it("reports a service failure", async () => {
    const d = deps({
      invite: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    const { status, body } = await run(d);
    expect([status, body]).toEqual([503, { error: "unavailable" }]);
    expect(d.log).toHaveBeenCalled();
  });
});
