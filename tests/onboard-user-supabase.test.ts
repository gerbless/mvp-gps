import { afterEach, describe, expect, it, vi } from "vitest";
import type { OnboardInput } from "../supabase/functions/onboard-user/handler";
import { createDeps } from "../supabase/functions/onboard-user/supabase-deps";

type Admin = Parameters<typeof createDeps>[0];
type Caller = ReturnType<Parameters<typeof createDeps>[1]>;

const input: OnboardInput = {
  email: "ana@example.com",
  fullName: "Ana Pérez",
  role: "conductor",
  phone: "+56912345678",
  clientId: null,
  clientName: null,
  clientRut: null,
};

afterEach(() => vi.restoreAllMocks());

function caller({
  userError = null as object | null,
  profile = { role: "operaciones", active: true } as object | null,
  profileError = null as object | null,
} = {}) {
  const eq = vi.fn(() => ({ maybeSingle: async () => ({ data: profile, error: profileError }) }));
  const client = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: userError ? null : { id: "caller-id" } },
        error: userError,
      })),
    },
    from: vi.fn(() => ({ select: () => ({ eq }) })),
  };
  return { client: client as unknown as Caller, eq, getUser: client.auth.getUser };
}

function deps(admin: object, who = caller()) {
  return createDeps(admin as Admin, () => who.client);
}

describe("findCaller", () => {
  it("accepts an active operations profile read with the caller's token", async () => {
    const who = caller();
    await expect(deps({}, who).findCaller("token")).resolves.toBe("operations");
    expect(who.getUser).toHaveBeenCalledWith("token");
    expect(who.eq).toHaveBeenCalledWith("id", "caller-id");
  });

  it.each([
    null,
    { role: "operaciones", active: false },
    { role: "cliente", active: true },
    { role: "conductor", active: true },
  ])("forbids the profile %j", async (profile) => {
    await expect(deps({}, caller({ profile })).findCaller("token")).resolves.toBe("forbidden");
  });

  it("treats a rejected token as unauthenticated", async () => {
    const who = caller({ userError: { name: "AuthApiError", status: 401 } });
    await expect(deps({}, who).findCaller("token")).resolves.toBe("unauthenticated");
  });

  it.each([
    caller({ userError: { name: "AuthRetryableFetchError", status: 0 } }),
    caller({ userError: { name: "AuthApiError", status: 503 } }),
    caller({ profileError: { code: "PGRST000" } }),
  ])("does not read an outage as a refusal", async (who) => {
    await expect(deps({}, who).findCaller("token")).rejects.toBeTruthy();
  });
});

describe("invite", () => {
  const invite = (result: object) =>
    deps({ auth: { admin: { inviteUserByEmail: async () => result } } }).invite(
      "ana@example.com",
      "request",
    );

  it("returns the new account", async () => {
    await expect(invite({ data: { user: { id: "new" } }, error: null })).resolves.toEqual({
      status: "invited",
      userId: "new",
    });
  });

  it.each([
    [{ code: "email_exists", status: 422 }, "exists"],
    [{ code: "over_email_send_rate_limit", status: 429 }, "rate_limited"],
    [{ code: "validation_failed", status: 400 }, "invalid_email"],
    [{ code: "email_address_invalid", status: 400 }, "invalid_email"],
  ])("classifies %j", async (error, status) => {
    await expect(invite({ data: { user: null }, error })).resolves.toEqual({ status });
  });

  it("throws any other failure", async () => {
    await expect(invite({ data: { user: null }, error: { status: 500 } })).rejects.toEqual({
      status: 500,
    });
  });
});

describe("saveRecords", () => {
  it("passes every value to the database function", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    await expect(deps({ rpc }).saveRecords("new", input)).resolves.toBe("saved");
    expect(rpc).toHaveBeenCalledWith("onboard_user_records", {
      p_user_id: "new",
      p_full_name: "Ana Pérez",
      p_role: "conductor",
      p_phone: "+56912345678",
      p_client_id: null,
      p_client_name: null,
      p_client_rut: null,
    });
  });

  it.each([
    [{ code: "LT001", message: "" }, "has_profile"],
    [{ code: "23505", message: 'violates unique constraint "profiles_pkey"' }, "has_profile"],
    [
      { code: "23505", message: 'violates unique constraint "clients_name_unique"' },
      "organization_exists",
    ],
    [
      { code: "23503", message: 'violates foreign key constraint "profiles_client_id_fkey"' },
      "organization_missing",
    ],
  ])("classifies %j", async (error, outcome) => {
    await expect(deps({ rpc: async () => ({ error }) }).saveRecords("new", input)).resolves.toBe(
      outcome,
    );
  });

  it("throws any other failure", async () => {
    const error = { code: "23503", message: 'violates foreign key constraint "profiles_id_fkey"' };
    await expect(deps({ rpc: async () => ({ error }) }).saveRecords("new", input)).rejects.toBe(
      error,
    );
  });
});

describe("other operations", () => {
  it.each([
    ["user-id", "user-id"],
    [null, null],
  ])("asks the database for the account of an email (%j)", async (data, expected) => {
    const rpc = vi.fn(async () => ({ data, error: null }));
    await expect(deps({ rpc }).findAccount("ana@example.com")).resolves.toBe(expected);
    expect(rpc).toHaveBeenCalledWith("account_id", { p_email: "ana@example.com" });
  });

  it.each([true, false])("asks the database whether a name is taken (%s)", async (data) => {
    const rpc = vi.fn(async () => ({ data, error: null }));
    await expect(deps({ rpc }).organizationNameTaken("Acme")).resolves.toBe(data);
    expect(rpc).toHaveBeenCalledWith("organization_name_taken", { p_name: "Acme" });
  });

  it.each([
    [{ id: "c1" }, true],
    [null, false],
  ])("tells whether an organization exists (%j)", async (data, expected) => {
    const eq = vi.fn(() => ({ maybeSingle: async () => ({ data, error: null }) }));
    const admin = { from: () => ({ select: () => ({ eq }) }) };
    await expect(deps(admin).organizationExists("c1")).resolves.toBe(expected);
    expect(eq).toHaveBeenCalledWith("id", "c1");
  });

  it.each(["discarded", "in_use", "not_owned"])(
    "discards an account only through the database (%s)",
    async (data) => {
      const rpc = vi.fn(async () => ({ data, error: null }));
      await expect(deps({ rpc }).discardAccount("new", "request")).resolves.toBe(data);
      expect(rpc).toHaveBeenCalledWith("discard_account", {
        p_user_id: "new",
        p_request: "request",
      });
    },
  );

  it("throws on an unknown discard answer", async () => {
    const rpc = async () => ({ data: null, error: null });
    await expect(deps({ rpc }).discardAccount("new", "request")).rejects.toThrow();
  });

  it("tags the invitation with the request that sends it", async () => {
    const inviteUserByEmail = vi.fn(async () => ({ data: { user: { id: "new" } }, error: null }));
    const admin = { auth: { admin: { inviteUserByEmail } } };
    await expect(deps(admin).invite("ana@example.com", "request")).resolves.toEqual({
      status: "invited",
      userId: "new",
    });
    expect(inviteUserByEmail).toHaveBeenCalledWith("ana@example.com", {
      data: { onboarding_request: "request" },
    });
  });

  it("throws when a query or a deletion fails", async () => {
    const error = { code: "x" };
    const failing = deps({
      rpc: async () => ({ data: null, error }),
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ error }) }) }) }),
    });
    await expect(failing.findAccount("a@b.cl")).rejects.toBe(error);
    await expect(failing.organizationNameTaken("Acme")).rejects.toBe(error);
    await expect(failing.organizationExists("c1")).rejects.toBe(error);
    await expect(failing.discardAccount("new", "request")).rejects.toBe(error);
  });

  it("records a removed account with ids only", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    deps({}).logRelease("user-id", "request-id");

    expect(log).toHaveBeenCalledExactlyOnceWith("Onboarding removed an account without profile", {
      userId: "user-id",
      requestId: "request-id",
    });
  });

  it("logs no message, which may carry personal data", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    deps({}).log("save-records", { code: "23505", message: "ana@example.com", status: 409 });
    expect(log).toHaveBeenCalledWith("Onboarding failure", {
      operation: "save-records",
      name: undefined,
      code: "23505",
      status: 409,
    });
  });
});

describe("releaseAccount", () => {
  it.each(["released", "in_use", "recent", "activated", "blocked"])(
    "asks the database and returns %s",
    async (answer) => {
      const rpc = vi.fn(async () => ({ data: answer, error: null }));

      await expect(deps({ rpc }).releaseAccount("user-id")).resolves.toBe(answer);
      expect(rpc).toHaveBeenCalledWith("release_orphan_account", { p_user_id: "user-id" });
    },
  );

  it.each([
    { data: null, error: { code: "PGRST000" } },
    { data: "something else", error: null },
  ])("throws on %j", async (result) => {
    const rpc = vi.fn(async () => result);

    await expect(deps({ rpc }).releaseAccount("user-id")).rejects.toBeTruthy();
  });
});
