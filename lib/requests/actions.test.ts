import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequest, type RequestState } from "./actions";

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

const previous: RequestState = { attempt: 3 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY = "10000000-0000-4000-8000-000000000001";
const CLIENT = "20000000-0000-4000-8000-0000000000c1";
const SITE_A = "30000000-0000-4000-8000-0000000000a1";
const SITE_B = "30000000-0000-4000-8000-0000000000a2";

const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const ORIGIN =
  "Elige el origen: un sitio guardado o escribe una dirección (máximo 200 caracteres).";
const DESTINATION =
  "Elige el destino: un sitio guardado o escribe una dirección (máximo 200 caracteres).";
const PICKUP = "Ingresa la fecha y hora de retiro, en el futuro.";
const CARGO = "Describe la carga (máximo 1000 caracteres).";
const ORIGIN_CONTACT = "Ingresa el nombre y el teléfono del responsable en origen.";
const DESTINATION_CONTACT = "Ingresa el nombre y el teléfono del responsable en destino.";
const NO_NOTICE = "Agrega al menos un contacto de aviso.";
const PARTIAL_NOTICE = "Cada contacto de aviso necesita nombre y teléfono.";
const PHONE = "Ingresa los teléfonos en formato internacional, por ejemplo +56912345678.";
const NAME = "Los nombres tienen hasta 120 caracteres.";

const valid: Record<string, string> = {
  creationKey: KEY,
  clientId: "",
  originSite: SITE_A,
  originAddress: "",
  destinationSite: "",
  destinationAddress: "  Av. Destino 123, Santiago  ",
  pickupAt: "2030-12-10T09:30",
  cargo: "  Cemento 20 sacos  ",
  originName: " Olga Origen ",
  originPhone: "9 1111 0001",
  destinationName: "Dario Destino",
  destinationPhone: "+56911110002",
  avisoName1: "Ana Aviso",
  avisoPhone1: "+56911110003",
};

// What the action gives back for the form: every field, the unused notice rows empty.
const typedBack = {
  ...Object.fromEntries(
    [2, 3, 4, 5].flatMap((row) => [
      [`avisoName${row}`, ""],
      [`avisoPhone${row}`, ""],
    ]),
  ),
  ...valid,
};

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
const accepted = () => rpc.mockResolvedValue({ data: "request-id", error: null, status: 200 });
const file = (changes: Record<string, string> = {}) =>
  createRequest(previous, form({ ...valid, ...changes }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("createRequest", () => {
  it("sends the request with its contacts and confirms with a new key", async () => {
    signedIn();
    accepted();

    const state = await file();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("create_transport_request", {
      p_creation_key: KEY,
      p_client_id: null,
      p_origin_site_id: SITE_A,
      p_origin_address: null,
      p_destination_site_id: null,
      p_destination_address: "Av. Destino 123, Santiago",
      p_pickup_at: "2030-12-10T12:30:00.000Z",
      p_cargo: "Cemento 20 sacos",
      p_contacts: [
        { role: "responsable_origen", name: "Olga Origen", phone: "+56911110001" },
        { role: "responsable_destino", name: "Dario Destino", phone: "+56911110002" },
        { role: "aviso", name: "Ana Aviso", phone: "+56911110003" },
      ],
    });
    expect(state).toEqual({
      attempt: 4,
      done: "Solicitud enviada.",
      key: expect.stringMatching(UUID),
    });
    expect(state.key).not.toBe(KEY);
  });

  it("sends the client that operations chose", async () => {
    signedIn();
    accepted();

    await file({ clientId: CLIENT });

    expect(rpc.mock.calls[0][1].p_client_id).toBe(CLIENT);
  });

  it.each(["", "not-an-id", `${CLIENT}x`])("sends no client for %j", async (typed) => {
    signedIn();
    accepted();

    await file({ clientId: typed });

    expect(rpc.mock.calls[0][1].p_client_id).toBeNull();
  });

  it("uses only the site when both a site and an address are given", async () => {
    signedIn();
    accepted();

    await file({ originSite: SITE_A, originAddress: "Calle 1", destinationSite: SITE_B });

    const sent = rpc.mock.calls[0][1];
    expect(sent.p_origin_site_id).toBe(SITE_A);
    expect(sent.p_origin_address).toBeNull();
    expect(sent.p_destination_site_id).toBe(SITE_B);
    expect(sent.p_destination_address).toBeNull();
  });

  it("uses the address when no site is chosen", async () => {
    signedIn();
    accepted();

    await file({ originSite: "", originAddress: "  Calle 1  " });

    const sent = rpc.mock.calls[0][1];
    expect(sent.p_origin_site_id).toBeNull();
    expect(sent.p_origin_address).toBe("Calle 1");
  });

  it("treats a site that is not an id as no site", async () => {
    signedIn();
    accepted();

    await file({ originSite: "not-an-id", originAddress: "Calle 1" });

    const sent = rpc.mock.calls[0][1];
    expect(sent.p_origin_site_id).toBeNull();
    expect(sent.p_origin_address).toBe("Calle 1");
  });

  it.each([
    ["a winter hour", "2030-07-10T09:30", "2030-07-10T13:30:00.000Z"],
    ["a summer hour", "2030-12-10T09:30", "2030-12-10T12:30:00.000Z"],
  ])("sends %s in UTC", async (_label, typed, utc) => {
    signedIn();
    accepted();

    await file({ pickupAt: typed });

    expect(rpc.mock.calls[0][1].p_pickup_at).toBe(utc);
  });

  it("sends the notice contacts in order, skipping the empty rows", async () => {
    signedIn();
    accepted();

    await file({
      avisoName2: "  ",
      avisoPhone2: "",
      avisoName3: "Tercero",
      avisoPhone3: "9 1111 0004",
      avisoName5: "Quinto",
      avisoPhone5: "00 56 9 1111 0005",
    });

    expect(rpc.mock.calls[0][1].p_contacts.slice(2)).toEqual([
      { role: "aviso", name: "Ana Aviso", phone: "+56911110003" },
      { role: "aviso", name: "Tercero", phone: "+56911110004" },
      { role: "aviso", name: "Quinto", phone: "+56911110005" },
    ]);
  });

  it("ignores a sixth notice row", async () => {
    signedIn();
    accepted();

    await file({ avisoName6: "Sexto", avisoPhone6: "+56911110006" });

    expect(rpc.mock.calls[0][1].p_contacts).toHaveLength(3);
  });

  it("sends no key when the form carries none that is valid", async () => {
    signedIn();
    accepted();

    await file({ creationKey: "garbage" });

    expect(rpc.mock.calls[0][1].p_creation_key).toBeNull();
  });

  it.each([
    ["no origin", { originSite: "", originAddress: "" }, ORIGIN],
    ["a blank origin address", { originSite: "", originAddress: "   " }, ORIGIN],
    ["a long origin address", { originSite: "", originAddress: "d".repeat(201) }, ORIGIN],
    ["no destination", { destinationSite: "", destinationAddress: "" }, DESTINATION],
    ["a blank destination", { destinationSite: "", destinationAddress: " \t " }, DESTINATION],
    [
      "a long destination",
      { destinationSite: "", destinationAddress: "d".repeat(201) },
      DESTINATION,
    ],
    ["no date", { pickupAt: "" }, PICKUP],
    ["an invalid date", { pickupAt: "2030-02-30T09:30" }, PICKUP],
    ["a date in the past", { pickupAt: "2000-01-01T09:30" }, PICKUP],
    ["an hour that does not exist", { pickupAt: "2030-09-08T00:30" }, PICKUP],
    ["no cargo", { cargo: "" }, CARGO],
    ["a blank cargo", { cargo: "   " }, CARGO],
    ["a long cargo", { cargo: "c".repeat(1001) }, CARGO],
    ["no origin person", { originName: "" }, ORIGIN_CONTACT],
    ["a blank origin person", { originName: "  " }, ORIGIN_CONTACT],
    ["no origin phone", { originPhone: "" }, ORIGIN_CONTACT],
    ["no destination person", { destinationName: "" }, DESTINATION_CONTACT],
    ["no destination phone", { destinationPhone: " " }, DESTINATION_CONTACT],
    ["no notice", { avisoName1: "", avisoPhone1: "" }, NO_NOTICE],
    ["a notice without phone", { avisoPhone1: "" }, PARTIAL_NOTICE],
    ["a notice without name", { avisoName1: " " }, PARTIAL_NOTICE],
    ["a second notice without phone", { avisoName2: "Otro" }, PARTIAL_NOTICE],
    ["a phone that is not a number", { originPhone: "llamar luego" }, PHONE],
    ["a notice phone that is not a number", { avisoPhone1: "12" }, PHONE],
    ["a long name", { originName: "n".repeat(121) }, NAME],
    ["a long notice name", { avisoName1: "n".repeat(121) }, NAME],
  ])("refuses %s without calling the database", async (_label, changes, message) => {
    signedIn();

    const state = await file(changes);

    expect(rpc).not.toHaveBeenCalled();
    expect(state.error).toBe(message);
    expect(state.attempt).toBe(4);
    expect(state.done).toBeUndefined();
  });

  it("accepts the limits: 200, 1000 and 120 characters", async () => {
    signedIn();
    accepted();

    const state = await file({
      originSite: "",
      originAddress: "d".repeat(200),
      cargo: "c".repeat(1000),
      originName: "n".repeat(120),
    });

    expect(state.error).toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("gives back what was typed with the same key when it is refused", async () => {
    signedIn();

    const state = await file({ cargo: "" });

    expect(state.values).toEqual({ ...typedBack, cargo: "" });
    expect(state.key).toBeUndefined();
  });

  it("gives back every notice row that was typed", async () => {
    signedIn();

    const state = await file({ cargo: "", avisoName3: "Tercero", avisoPhone3: "x" });

    expect(state.values?.avisoName3).toBe("Tercero");
    expect(state.values?.avisoPhone3).toBe("x");
  });

  it("gives back the typed phones, not the normalized ones, when the database refuses", async () => {
    signedIn();
    rpc.mockResolvedValue({ data: null, error: { code: "LT405" }, status: 400 });

    const state = await file();

    expect(state.values?.originPhone).toBe("9 1111 0001");
  });

  it.each([
    ["LT401", "Elige un cliente existente."],
    ["LT402", CARGO],
    ["LT403", PICKUP],
    [
      "LT404",
      "Revisa el origen y el destino: un sitio guardado o una dirección de hasta 200 caracteres.",
    ],
    ["LT405", "El sitio elegido no pertenece al cliente."],
    [
      "LT406",
      "Revisa los contactos: un responsable en origen, uno en destino y de 1 a 5 avisos, con teléfono en formato internacional.",
    ],
    ["42501", "No tienes permiso para crear solicitudes."],
  ])("explains the database code %s", async (code, message) => {
    signedIn();
    rpc.mockResolvedValue({ data: null, error: { code }, status: 400 });

    const state = await file();

    expect(state.error).toBe(message);
    expect(state.values).toEqual(typedBack);
    expect(logAuthFailure).not.toHaveBeenCalled();
  });

  it("asks to sign in again when the session is refused", async () => {
    signedIn();
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST301" }, status: 401 });

    const state = await file();

    expect(state.error).toBe(SESSION);
  });

  it("hides what the database says about anything else and logs only the code", async () => {
    signedIn();
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "secret" }, status: 500 });

    const state = await file();

    expect(state.error).toBe(SERVICE);
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
    expect(logAuthFailure).toHaveBeenCalledWith("create-request", { name: "XX000", status: 500 });
  });

  it("reports an unavailable service without calling the database", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 500, name: "AuthRetryableFetchError" },
    });

    const state = await file();

    expect(rpc).not.toHaveBeenCalled();
    expect(state.error).toBe(SERVICE);
    expect(state.values).toEqual(typedBack);
  });

  it("sends a person without session to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(file()).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });
});
