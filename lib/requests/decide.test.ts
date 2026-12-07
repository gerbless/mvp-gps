import { afterEach, describe, expect, it, vi } from "vitest";
import { approveRequest, rejectRequest, type DecisionState } from "./decide";

const getUser = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());
const logAuthFailure = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}));
vi.mock("../auth/errors", async (original) => ({
  ...(await original<typeof import("../auth/errors")>()),
  logAuthFailure,
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const ID = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const previous: DecisionState = { attempt: 3 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
};
const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
const accepted = (data = "aprobada") => rpc.mockResolvedValue({ data, error: null, status: 200 });
const refused = (code: string, status = 400) =>
  rpc.mockResolvedValue({ data: null, error: { code, message: "secret" }, status });

const approve = (fields: Record<string, string> = { requestId: ID }) =>
  approveRequest(previous, form(fields));
const reject = (fields: Record<string, string> = { requestId: ID, reason: "Sin camiones" }) =>
  rejectRequest(previous, form(fields));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("approveRequest", () => {
  it("approves through the database, with no reason", async () => {
    signedIn();
    accepted();

    const state = await approve();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("decide_transport_request", {
      p_request_id: ID,
      p_decision: "aprobada",
      p_reason: null,
    });
    expect(state).toEqual({ attempt: 4, done: "Solicitud aprobada." });
  });

  it("ignores a reason sent along with an approval", async () => {
    signedIn();
    accepted();

    await approve({ requestId: ID, reason: "not kept" });

    expect(rpc.mock.calls[0][1].p_reason).toBeNull();
  });

  it.each(["", "abc", `${ID}x`, `x${ID}`, "' or 1=1 --"])(
    "does not call the database for the request %j",
    async (requestId) => {
      signedIn();

      const state = await approve({ requestId });

      expect(rpc).not.toHaveBeenCalled();
      expect(state).toEqual({ attempt: 4, error: "No encontramos la solicitud." });
    },
  );

  it("does not call the database without a request", async () => {
    signedIn();

    expect((await approveRequest(previous, new FormData())).error).toBe(
      "No encontramos la solicitud.",
    );
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("rejectRequest", () => {
  it("rejects through the database with the reason without the blanks around it", async () => {
    signedIn();
    accepted("rechazada");

    const state = await reject({ requestId: ID, reason: "  \u00a0 Sin camiones esa semana \t " });

    expect(rpc).toHaveBeenCalledWith("decide_transport_request", {
      p_request_id: ID,
      p_decision: "rechazada",
      p_reason: "Sin camiones esa semana",
    });
    expect(state).toEqual({ attempt: 4, done: "Solicitud rechazada." });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["blank", "   "],
    ["hard space", "\u00a0 \t"],
  ])("asks for the reason when it is %s, without calling the database", async (_label, reason) => {
    signedIn();

    const state = await rejectRequest(
      previous,
      form(reason === undefined ? { requestId: ID } : { requestId: ID, reason }),
    );

    expect(rpc).not.toHaveBeenCalled();
    expect(state).toEqual({
      attempt: 4,
      error: "Ingresa el motivo del rechazo.",
      reason: reason ?? "",
    });
  });

  it("keeps the reason typed when it is refused, so nobody writes it again", async () => {
    signedIn();

    const state = await reject({ requestId: ID, reason: "x".repeat(501) });

    expect(rpc).not.toHaveBeenCalled();
    expect(state.error).toBe("El motivo tiene hasta 500 caracteres.");
    expect(state.reason).toBe("x".repeat(501));
  });

  it("accepts a reason of exactly five hundred characters, even with blanks around it", async () => {
    signedIn();
    accepted("rechazada");

    await reject({ requestId: ID, reason: ` ${"x".repeat(500)} ` });

    expect(rpc.mock.calls[0][1].p_reason).toBe("x".repeat(500));
  });

  it("does not call the database for a request that is not valid", async () => {
    signedIn();

    const state = await reject({ requestId: "abc", reason: "No" });

    expect(rpc).not.toHaveBeenCalled();
    expect(state.error).toBe("No encontramos la solicitud.");
  });

  it("keeps the reason when the database refuses", async () => {
    signedIn();
    refused("LT504");

    const state = await reject({ requestId: ID, reason: "Sin camiones" });

    expect(state.error).toBe("Esta solicitud ya fue decidida.");
    expect(state.reason).toBe("Sin camiones");
  });
});

describe("what the database answers", () => {
  it.each([
    ["LT501", "Elige aprobar o rechazar."],
    ["LT502", "No encontramos la solicitud."],
    ["LT503", "Ingresa el motivo del rechazo (hasta 500 caracteres)."],
    ["LT504", "Esta solicitud ya fue decidida."],
    ["42501", "No tienes permiso para decidir solicitudes."],
  ])("explains %s", async (code, message) => {
    signedIn();
    refused(code);

    expect((await approve()).error).toBe(message);
    expect(logAuthFailure).not.toHaveBeenCalled();
  });

  it("tells the person the session expired when the answer is 401", async () => {
    signedIn();
    refused("PGRST301", 401);

    expect((await approve()).error).toBe(SESSION);
  });

  it("reports an unknown failure as a service problem and logs only the code", async () => {
    signedIn();
    refused("XX000", 500);

    const state = await approve();

    expect(state.error).toBe(SERVICE);
    expect(logAuthFailure).toHaveBeenCalledWith("decide-request", { name: "XX000", status: 500 });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });

  it("reports an unavailable service without calling the database", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 500, name: "AuthRetryableFetchError" },
    });

    expect((await approve()).error).toBe(SERVICE);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends a person without a session to sign in, without calling the database", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(approve()).rejects.toThrow("redirect:/login");
    await expect(reject()).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("keeping the screens up to date", () => {
  const refreshed = () => revalidatePath.mock.calls.map(([path, type]) => `${path} ${type}`).sort();
  const ALL = [
    "/cliente/requests page",
    "/cliente/requests/[id] page",
    "/ops/requests page",
    "/ops/requests/[id] page",
  ];

  it("refreshes the lists and the details of both areas after an approval and a rejection", async () => {
    signedIn();
    accepted();
    await approve();
    expect(refreshed()).toEqual(ALL);

    revalidatePath.mockClear();
    accepted("rechazada");
    await reject();
    expect(refreshed()).toEqual(ALL);
  });

  it("refreshes them too when it turns out somebody decided first", async () => {
    signedIn();
    refused("LT504");

    await approve();

    expect(refreshed()).toEqual(ALL);
  });

  it.each(["LT501", "LT502", "LT503", "42501", "XX000"])(
    "does not refresh anything for %s",
    async (code) => {
      signedIn();
      refused(code);

      await approve();

      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("does not refresh anything when nothing reached the database", async () => {
    signedIn();

    await approve({ requestId: "abc" });
    await reject({ requestId: ID, reason: "" });

    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
