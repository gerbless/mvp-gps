import { describe, expect, it, vi } from "vitest";
import { handleOnboard, type OnboardDeps } from "../supabase/functions/onboard-user/handler";

const CLIENT_ID = "00000000-0000-0000-0000-0000000000c1";

function deps(overrides: Partial<OnboardDeps> = {}) {
  return {
    findCaller: vi.fn(async () => "operations" as const),
    findAccount: vi.fn(async (): Promise<string | null> => null),
    organizationExists: vi.fn(async (id: string) => id === CLIENT_ID),
    organizationNameTaken: vi.fn(async () => false),
    releaseAccount: vi.fn(
      async (): Promise<"released" | "in_use" | "recent" | "activated" | "blocked"> => "in_use",
    ),
    invite: vi.fn(async () => ({ status: "invited" as const, userId: "new-user" })),
    saveRecords: vi.fn(async () => "saved" as const),
    discardAccount: vi.fn(async (): Promise<"discarded" | "in_use" | "not_owned"> => "discarded"),
    log: vi.fn(),
    logRelease: vi.fn(),
    ...overrides,
  };
}

const operationsInput = {
  email: " Ana@Example.com ",
  fullName: " Ana Pérez ",
  role: "operaciones",
};
const driverInput = { ...operationsInput, role: "conductor", phone: "+56 9 1234 5678" };
const clientInput = { ...operationsInput, role: "cliente", clientId: CLIENT_ID };
const newOrganization = {
  ...operationsInput,
  role: "cliente",
  clientName: "Nueva SA",
  clientRut: "76.000.000-0",
};

function request(body: unknown, token: string | null = "caller-token", method = "POST") {
  return new Request("http://localhost/onboard-user", {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

async function run(body: unknown, d = deps(), token: string | null = "caller-token") {
  const response = await handleOnboard(request(body, token), d);
  return { status: response.status, body: await response.json(), d };
}

type MockCalls = { mock: { calls: unknown[][] } };

// The id the invitation was tagged with.
const requestOf = (d: ReturnType<typeof deps>) =>
  (d.invite as unknown as MockCalls).mock.calls[0][1];

function expectNothingCreated(d: ReturnType<typeof deps>) {
  expect(d.releaseAccount).not.toHaveBeenCalled();
  expect(d.invite).not.toHaveBeenCalled();
  expect(d.saveRecords).not.toHaveBeenCalled();
  expect(d.discardAccount).not.toHaveBeenCalled();
}

describe("authorization", () => {
  it("rejects a request without a token", async () => {
    const { status, body, d } = await run(operationsInput, deps(), null);
    expect([status, body]).toEqual([401, { error: "unauthenticated" }]);
    expect(d.findCaller).not.toHaveBeenCalled();
    expectNothingCreated(d);
  });

  it.each([
    ["unauthenticated", 401],
    ["forbidden", 403],
  ] as const)("rejects a %s caller", async (caller, expected) => {
    const { status, body, d } = await run(
      operationsInput,
      deps({ findCaller: vi.fn(async () => caller) }),
    );
    expect([status, body]).toEqual([expected, { error: caller }]);
    expect(d.findCaller).toHaveBeenCalledWith("caller-token");
    expectNothingCreated(d);
  });

  it("only accepts POST", async () => {
    const d = deps();
    const response = await handleOnboard(request(null, "caller-token", "GET"), d);
    expect(response.status).toBe(405);
    expectNothingCreated(d);
  });
});

describe("validation", () => {
  it.each([
    ["email", { ...operationsInput, email: "" }],
    ["email", { ...operationsInput, email: "ana.example.com" }],
    ["email", { ...operationsInput, email: "a..b@example.com" }],
    ["email", { ...operationsInput, email: "x@example..com" }],
    ["email", { ...operationsInput, email: "a,b@example.com" }],
    ["email", { ...operationsInput, email: "<x>@example.com" }],
    ["email", { ...operationsInput, email: "añá@example.com" }],
    ["fullName", { ...operationsInput, fullName: "   " }],
    ["fullName", { ...operationsInput, fullName: "a".repeat(121) }],
    ["role", { ...operationsInput, role: "admin" }],
    ["organization", { ...clientInput, clientId: "" }],
    ["organization", { ...clientInput, clientId: "not-an-id" }],
    ["organization", { ...clientInput, clientName: "Other" }],
    ["organization", { ...clientInput, clientId: undefined, clientName: "  " }],
    ["clientRut", { ...newOrganization, clientRut: undefined }],
    ["clientRut", { ...newOrganization, clientRut: "" }],
    ["clientRut", { ...newOrganization, clientRut: "   " }],
    ["clientRut", { ...newOrganization, clientRut: "76.000.000-1" }],
    ["clientRut", { ...newOrganization, clientRut: "760000000" }],
    ["clientRut", { ...newOrganization, clientRut: 76000000 }],
    ["phone", { ...driverInput, phone: "" }],
    ["phone", { ...driverInput, phone: "912345678" }],
  ])("rejects an invalid %s", async (field, input) => {
    const { status, body, d } = await run(input);
    expect([status, body]).toEqual([422, { error: "invalid", field }]);
    expectNothingCreated(d);
  });

  it.each(["not json", "null", "[1]", '"text"'])("rejects the body %s", async (raw) => {
    const { status, d } = await run(raw);
    expect(status).toBe(422);
    expectNothingCreated(d);
  });

  it("rejects an organization that does not exist", async () => {
    const { status, body, d } = await run({
      ...clientInput,
      clientId: "00000000-0000-0000-0000-0000000000c9",
    });
    expect([status, body]).toEqual([422, { error: "organization_missing" }]);
    expectNothingCreated(d);
  });

  it("asks the database whether a new organization name is taken", async () => {
    const { status, body, d } = await run(
      { ...newOrganization, clientName: " ACME build " },
      deps({ organizationNameTaken: vi.fn(async () => true) }),
    );
    expect([status, body]).toEqual([409, { error: "organization_exists" }]);
    expect(d.organizationNameTaken).toHaveBeenCalledWith("ACME build");
    expectNothingCreated(d);
  });

  it("does not touch an email whose account has a profile", async () => {
    const { status, body, d } = await run(
      operationsInput,
      deps({ findAccount: vi.fn(async () => "other-user") }),
    );
    expect([status, body]).toEqual([409, { error: "account_exists" }]);
    expect(d.findAccount).toHaveBeenCalledWith("ana@example.com");
    expect(d.releaseAccount).toHaveBeenCalledWith("other-user");
    expect(d.invite).not.toHaveBeenCalled();
    expect(d.saveRecords).not.toHaveBeenCalled();
    expect(d.discardAccount).not.toHaveBeenCalled();
  });
});

describe("onboarding", () => {
  it("invites and saves a normalized operations user", async () => {
    const { status, body, d } = await run({ ...operationsInput, phone: "x", clientName: "y" });
    expect([status, body]).toEqual([201, { ok: true }]);
    expect(d.invite).toHaveBeenCalledWith(
      "ana@example.com",
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(d.saveRecords).toHaveBeenCalledWith("new-user", {
      email: "ana@example.com",
      fullName: "Ana Pérez",
      role: "operaciones",
      phone: null,
      clientId: null,
      clientName: null,
      clientRut: null,
    });
    expect(d.organizationExists).not.toHaveBeenCalled();
    expect(d.organizationNameTaken).not.toHaveBeenCalled();
    expect(d.discardAccount).not.toHaveBeenCalled();
  });

  it("saves a driver phone without spaces", async () => {
    const { d } = await run(driverInput);
    expect(d.saveRecords).toHaveBeenCalledWith(
      "new-user",
      expect.objectContaining({ role: "conductor", phone: "+56912345678" }),
    );
  });

  it("saves a client in a new organization", async () => {
    const { status, d } = await run({
      ...clientInput,
      clientId: undefined,
      clientName: " Nueva SA ",
      clientRut: " 76.000.000-0 ",
    });
    expect(status).toBe(201);
    expect(d.saveRecords).toHaveBeenCalledWith(
      "new-user",
      expect.objectContaining({
        clientId: null,
        clientName: "Nueva SA",
        clientRut: "76000000-0",
      }),
    );
  });

  it("saves a client in an existing organization", async () => {
    const { status, d } = await run(clientInput);
    expect(status).toBe(201);
    expect(d.saveRecords).toHaveBeenCalledWith(
      "new-user",
      expect.objectContaining({ clientId: CLIENT_ID, clientName: null }),
    );
  });

  it.each([
    ["exists", 409, "account_exists"],
    ["rate_limited", 429, "rate_limited"],
    ["invalid_email", 422, "invalid"],
  ] as const)("stops when the invitation is %s", async (outcome, expected, error) => {
    const { status, body, d } = await run(
      operationsInput,
      deps({ invite: vi.fn(async () => ({ status: outcome })) }),
    );
    expect([status, body]).toEqual([
      expected,
      outcome === "invalid_email" ? { error, field: "email" } : { error },
    ]);
    expect(d.saveRecords).not.toHaveBeenCalled();
    expect(d.discardAccount).not.toHaveBeenCalled();
  });
});

const lost = () =>
  vi.fn(async (): Promise<never> => {
    throw new Error("lost");
  });

describe("no half onboardings", () => {
  it.each([
    ["organization_exists", 409],
    ["organization_missing", 422],
  ] as const)("discards the new account on %s", async (outcome, expected) => {
    const { status, body, d } = await run(
      operationsInput,
      deps({ saveRecords: vi.fn(async () => outcome) }),
    );
    expect([status, body]).toEqual([expected, { error: outcome }]);
    expect(d.discardAccount).toHaveBeenCalledWith("new-user", requestOf(d));
  });

  it.each(["organization_exists", "organization_missing"] as const)(
    "reports the account as existing when it is in use after %s",
    async (outcome) => {
      const { status, body } = await run(
        operationsInput,
        deps({
          saveRecords: vi.fn(async () => outcome),
          discardAccount: vi.fn(async () => "in_use" as const),
        }),
      );
      expect([status, body]).toEqual([409, { error: "account_exists" }]);
    },
  );

  it("discards the new account when saving fails", async () => {
    const d = deps({ saveRecords: lost() });
    const { status, body } = await run(operationsInput, d);
    expect([status, body]).toEqual([500, { error: "creation_failed" }]);
    expect(d.discardAccount).toHaveBeenCalledWith("new-user", requestOf(d));
    expect(d.log).toHaveBeenCalledWith("save-records", expect.any(Error));
  });

  it("never discards an account that already has a profile", async () => {
    const { status, body, d } = await run(
      operationsInput,
      deps({ saveRecords: vi.fn(async () => "has_profile" as const) }),
    );
    expect([status, body]).toEqual([409, { error: "account_exists" }]);
    expect(d.discardAccount).not.toHaveBeenCalled();
  });

  it("succeeds when the profile was saved although the answer was lost", async () => {
    const { status, body } = await run(
      operationsInput,
      deps({ saveRecords: lost(), discardAccount: vi.fn(async () => "in_use" as const) }),
    );
    expect([status, body]).toEqual([201, { ok: true }]);
  });

  it.each([
    ["organization_exists", 409],
    ["organization_missing", 422],
  ] as const)("answers %s although another request owns the account", async (outcome, expected) => {
    const { status, body } = await run(
      operationsInput,
      deps({
        saveRecords: vi.fn(async () => outcome),
        discardAccount: vi.fn(async () => "not_owned" as const),
      }),
    );
    expect([status, body]).toEqual([expected, { error: outcome }]);
  });

  it("does not claim success when the save is lost on another request's account", async () => {
    const { status, body } = await run(
      operationsInput,
      deps({ saveRecords: lost(), discardAccount: vi.fn(async () => "not_owned" as const) }),
    );
    expect([status, body]).toEqual([500, { error: "creation_failed" }]);
  });

  it("tags every request differently", async () => {
    const d = deps();
    await run(operationsInput, d);
    await run(operationsInput, d);
    const tags = new Set((d.invite as unknown as MockCalls).mock.calls.map((call) => call[1]));
    expect(tags.size).toBe(2);
  });

  it("reports an account it could not discard", async () => {
    const d = deps({ saveRecords: lost(), discardAccount: lost() });
    const { status, body } = await run(operationsInput, d);
    expect([status, body]).toEqual([500, { error: "incomplete" }]);
    expect(d.log).toHaveBeenCalledWith("discard-account", expect.any(Error));
  });

  it.each(["findCaller", "findAccount", "organizationExists"] as const)(
    "reports a failing %s as a service failure",
    async (name) => {
      const { status, body, d } = await run(clientInput, deps({ [name]: lost() }));
      expect([status, body]).toEqual([503, { error: "unavailable" }]);
      expect(d.log).toHaveBeenCalledWith("onboard-user", expect.any(Error));
      expectNothingCreated(d);
    },
  );
});

describe("an invitation without a clear answer", () => {
  // The first lookup finds nothing; the second one runs after the invitation failed.
  const appears = (second: () => Promise<string | null>) =>
    vi
      .fn<(email: string) => Promise<string | null>>()
      .mockResolvedValueOnce(null)
      .mockImplementation(second);

  async function invite(overrides: Partial<OnboardDeps>) {
    const result = await run(operationsInput, deps({ invite: lost(), ...overrides }));
    expect(result.d.log).toHaveBeenCalledWith("invite", expect.any(Error));
    expect(result.d.saveRecords).not.toHaveBeenCalled();
    return result;
  }

  it("is a service failure when no account was created", async () => {
    const { status, body, d } = await invite({});
    expect([status, body]).toEqual([503, { error: "unavailable" }]);
    expect(d.findAccount).toHaveBeenCalledTimes(2);
    expect(d.discardAccount).not.toHaveBeenCalled();
  });

  it("discards the account it left behind", async () => {
    const { status, body, d } = await invite({ findAccount: appears(async () => "orphan") });
    expect([status, body]).toEqual([500, { error: "creation_failed" }]);
    expect(d.discardAccount).toHaveBeenCalledWith("orphan", requestOf(d));
  });

  it("keeps an account that is in use", async () => {
    const { status, body } = await invite({
      findAccount: appears(async () => "taken"),
      discardAccount: vi.fn(async () => "in_use" as const),
    });
    expect([status, body]).toEqual([409, { error: "account_exists" }]);
  });

  it("leaves another request's account alone", async () => {
    const { status, body } = await invite({
      findAccount: appears(async () => "theirs"),
      discardAccount: vi.fn(async () => "not_owned" as const),
    });
    expect([status, body]).toEqual([503, { error: "unavailable" }]);
  });

  it.each(["findAccount", "discardAccount"])(
    "reports an incomplete onboarding when %s fails",
    async (name) => {
      const { status, body, d } = await invite(
        name === "findAccount"
          ? { findAccount: appears(lost()) }
          : { findAccount: appears(async () => "orphan"), discardAccount: lost() },
      );
      expect([status, body]).toEqual([500, { error: "incomplete" }]);
      expect(d.log).toHaveBeenCalledWith("undo-invitation", expect.any(Error));
    },
  );
});

describe("an email that already has an account", () => {
  const existing = (answer: "released" | "in_use" | "recent" | "activated" | "blocked") =>
    deps({
      findAccount: vi.fn(async () => "old-user"),
      releaseAccount: vi.fn(async () => answer),
    });

  it("replaces an account that never got a profile and invites again with the role", async () => {
    const { status, d } = await run(driverInput, existing("released"));

    expect(status).toBe(201);
    expect(d.releaseAccount).toHaveBeenCalledExactlyOnceWith("old-user");
    expect(d.invite).toHaveBeenCalledOnce();
    expect(d.saveRecords).toHaveBeenCalledWith(
      "new-user",
      expect.objectContaining({ role: "conductor" }),
    );
  });

  it("records which account was removed and by which request, even if inviting fails", async () => {
    const d = deps({
      findAccount: vi.fn(async () => "old-user"),
      releaseAccount: vi.fn(async () => "released" as const),
      invite: vi.fn(async () => ({ status: "rate_limited" as const })),
    });

    const { status } = await run(operationsInput, d);

    expect(status).toBe(429);
    expect(d.logRelease).toHaveBeenCalledExactlyOnceWith("old-user", requestOf(d));
  });

  it.each([
    ["in_use", "account_exists"],
    ["recent", "account_exists"],
    ["activated", "account_without_profile"],
    ["blocked", "account_without_profile"],
  ] as const)("leaves an account that is %s untouched", async (answer, error) => {
    const { status, body, d } = await run(operationsInput, existing(answer));

    expect([status, body]).toEqual([409, { error }]);
    expect(d.invite).not.toHaveBeenCalled();
    expect(d.saveRecords).not.toHaveBeenCalled();
    expect(d.discardAccount).not.toHaveBeenCalled();
    expect(d.logRelease).not.toHaveBeenCalled();
  });

  it("reports a service failure when the account cannot be checked", async () => {
    const d = deps({
      findAccount: vi.fn(async () => "old-user"),
      releaseAccount: vi.fn(async () => {
        throw new Error("down");
      }),
    });

    const { status, body } = await run(operationsInput, d);

    expect([status, body]).toEqual([503, { error: "unavailable" }]);
    expect(d.invite).not.toHaveBeenCalled();
    expect(d.log).toHaveBeenCalled();
  });

  it("does not replace anything when the new organization name is taken", async () => {
    const d = deps({
      findAccount: vi.fn(async () => "old-user"),
      organizationNameTaken: vi.fn(async () => true),
    });

    const { status } = await run({ ...newOrganization, clientId: "", clientName: "Taken" }, d);

    expect(status).toBe(409);
    expect(d.releaseAccount).not.toHaveBeenCalled();
  });
});
