import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeException, registerIncident, type RecordState } from "./record-actions";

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

const TRIP = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const KEY = "3e2e4d31-9c50-4a80-8d86-3f9c5c6dbf44";
const previous: RecordState = { attempt: 3 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const PATH = `/ops/trips/${TRIP}`;

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
};
const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
const accepted = () => rpc.mockResolvedValue({ data: "id", error: null, status: 200 });
const refused = (code: string, status = 400) =>
  rpc.mockResolvedValue({ data: null, error: { code, message: "secret" }, status });

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("registerIncident", () => {
  const FIELDS = {
    tripId: TRIP,
    type: "Retraso",
    description: "  Taco en la ruta ",
    clientKey: KEY,
  };
  const register = (fields: Record<string, string> = FIELDS) =>
    registerIncident(previous, form(fields));

  it("registers through the database with the key and refreshes the trip", async () => {
    signedIn();
    accepted();

    const state = await register();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("register_incident", {
      p_trip_id: TRIP,
      p_type: "Retraso",
      p_description: "  Taco en la ruta ",
      p_client_key: KEY,
    });
    expect(state).toEqual({ attempt: 4, done: "Incidencia registrada." });
    expect(revalidatePath).toHaveBeenCalledWith(PATH, "page");
  });

  it("asks without a key when the form brings none or a bad one", async () => {
    signedIn();
    accepted();

    await register({ ...FIELDS, clientKey: "x" });

    expect(rpc).toHaveBeenCalledWith(
      "register_incident",
      expect.objectContaining({ p_client_key: null }),
    );
  });

  it.each([
    ["no trip", { ...FIELDS, tripId: "" }, "No encontramos el viaje."],
    ["a trip that is not an id", { ...FIELDS, tripId: "x" }, "No encontramos el viaje."],
    ["no type", { ...FIELDS, type: "" }, "Elige el tipo de incidencia."],
    ["no description", { ...FIELDS, description: "" }, "Describe lo que pasó."],
    ["a blank description", { ...FIELDS, description: "   " }, "Describe lo que pasó."],
  ])("does not ask the database with %s", async (_name, fields, error) => {
    signedIn();

    expect(await register(fields)).toMatchObject({ attempt: 4, error });
    expect(rpc).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });

  it.each([
    ["LT801", "No encontramos el viaje."],
    ["LT802", "Este viaje ya está cerrado y no recibe incidencias."],
    ["LT803", "Elige el tipo y describe lo que pasó."],
    ["42501", "No tienes permiso para registrar incidencias."],
  ])("says why the database refused with %s", async (code, error) => {
    signedIn();
    refused(code);

    expect(await register()).toMatchObject({ attempt: 4, error });
  });

  it("refreshes the page when the trip turned out to be closed", async () => {
    signedIn();
    refused("LT802");

    await register();

    expect(revalidatePath).toHaveBeenCalledWith(PATH, "page");
  });

  it("does not show what the database said when it is not a refusal it knows", async () => {
    signedIn();
    refused("XX000", 500);

    const state = await register();

    expect(state).toMatchObject({ attempt: 4, error: SERVICE });
    expect(JSON.stringify(state)).not.toContain("secret");
    expect(logAuthFailure).toHaveBeenCalledWith("register-incident", {
      name: "XX000",
      status: 500,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("asks to sign in again when the session was refused", async () => {
    signedIn();
    refused("PGRST301", 401);

    expect(await register()).toMatchObject({ attempt: 4, error: SESSION });
  });

  it("brings back what was written when it is refused, so it is not written again", async () => {
    signedIn();
    refused("XX000", 500);

    expect((await register()).values).toEqual({
      type: "Retraso",
      description: "  Taco en la ruta ",
    });
    expect((await register({ ...FIELDS, description: "" })).values).toEqual({
      type: "Retraso",
      description: "",
    });
  });

  it("brings back nothing when it was registered", async () => {
    signedIn();
    accepted();

    expect((await register()).values).toBeUndefined();
  });

  it("sends the person to sign in when there is no session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(register()).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("says the service failed when the session could not be read", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 503 } });

    expect(await register()).toMatchObject({ attempt: 4, error: SERVICE });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("authorizeException", () => {
  const FIELDS = { tripId: TRIP, rule: "entrega", reason: " Sin firma disponible " };
  const authorize = (fields: Record<string, string> = FIELDS) =>
    authorizeException(previous, form(fields));

  it("authorizes through the database and refreshes the trip", async () => {
    signedIn();
    accepted();

    const state = await authorize();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("authorize_exception", {
      p_trip_id: TRIP,
      p_rule: "entrega",
      p_reason: " Sin firma disponible ",
    });
    expect(state).toEqual({ attempt: 4, done: "Excepción autorizada." });
    expect(revalidatePath).toHaveBeenCalledWith(PATH, "page");
  });

  it.each([
    ["no trip", { ...FIELDS, tripId: "" }, "No encontramos el viaje."],
    ["no rule", { ...FIELDS, rule: "" }, "Elige la regla que se exceptúa."],
    ["an unknown rule", { ...FIELDS, rule: "ruta" }, "Elige la regla que se exceptúa."],
    ["no reason", { ...FIELDS, reason: "" }, "Escribe el motivo de la excepción."],
    ["a blank reason", { ...FIELDS, reason: "  " }, "Escribe el motivo de la excepción."],
  ])("does not ask the database with %s", async (_name, fields, error) => {
    signedIn();

    expect(await authorize(fields)).toMatchObject({ attempt: 4, error });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["LT801", "No encontramos el viaje."],
    ["LT802", "Este viaje ya está cerrado y no recibe excepciones."],
    ["LT804", "Elige la regla que se exceptúa."],
    ["LT316", "Escribe el motivo de la excepción."],
    ["42501", "Solo Operaciones puede autorizar excepciones."],
  ])("says why the database refused with %s", async (code, error) => {
    signedIn();
    refused(code);

    expect(await authorize()).toMatchObject({ attempt: 4, error });
  });

  it("does not show what the database said when it is not a refusal it knows", async () => {
    signedIn();
    refused("XX000", 500);

    const state = await authorize();

    expect(state).toMatchObject({ attempt: 4, error: SERVICE });
    expect(JSON.stringify(state)).not.toContain("secret");
    expect(logAuthFailure).toHaveBeenCalledWith("authorize-exception", {
      name: "XX000",
      status: 500,
    });
  });

  it("brings back what was written when it is refused, and nothing when it was authorized", async () => {
    signedIn();
    refused("XX000", 500);
    expect((await authorize()).values).toEqual({
      rule: "entrega",
      reason: " Sin firma disponible ",
    });
    expect((await authorize({ ...FIELDS, reason: "" })).values).toEqual({
      rule: "entrega",
      reason: "",
    });

    accepted();
    expect((await authorize()).values).toBeUndefined();
  });

  it("sends the person to sign in when there is no session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(authorize()).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });
});
