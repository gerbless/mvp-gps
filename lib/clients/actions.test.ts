import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createClientRecord,
  createSite,
  updateClientRecord,
  updateSite,
  type ClientState,
} from "./actions";

const getUser = vi.hoisted(() => vi.fn());
const result = vi.hoisted(() => vi.fn());
const calls = vi.hoisted(() => ({ list: [] as unknown[][] }));
const revalidatePath = vi.hoisted(() => vi.fn());

// A query builder that records each call and answers with the next queued result.
vi.mock("../supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["insert", "update", "select", "eq", "single"]) {
        builder[method] = (...args: unknown[]) => {
          calls.list.push([table, method, ...args]);
          return builder;
        };
      }
      builder.then = (resolve: (value: unknown) => unknown) => resolve(result());
      return builder;
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const previous: ClientState = { attempt: 3 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const RUT_MESSAGE = "Ingresa un RUT válido, por ejemplo 76.123.456-7.";
const CLIENT_ID = "00000000-0000-0000-0000-0000000000c1";
const SITE_ID = "00000000-0000-0000-0000-0000000000a1";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "ops" } }, error: null });
const written = () => calls.list.filter(([, method]) => method === "insert" || method === "update");

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  calls.list.length = 0;
});

describe("createClientRecord", () => {
  const typed = { name: " Nueva SA ", rut: "76.000.000-0" };

  it("saves the trimmed name and the canonical RUT", async () => {
    signedIn();
    result.mockReturnValue({ data: { id: CLIENT_ID }, error: null, status: 201 });

    await expect(createClientRecord(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      done: "Cliente creado.",
    });
    expect(written()).toEqual([["clients", "insert", { name: "Nueva SA", rut: "76000000-0" }]]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/clients");
  });

  it.each([
    ["no RUT", { name: "Nueva SA", rut: "" }],
    ["a blank RUT", { name: "Nueva SA", rut: "   " }],
    ["a wrong check digit", { name: "Nueva SA", rut: "76.000.000-1" }],
    ["a RUT without hyphen", { name: "Nueva SA", rut: "760000000" }],
  ])("refuses %s without calling the database and keeps what was typed", async (_label, values) => {
    signedIn();

    await expect(createClientRecord(previous, form(values))).resolves.toEqual({
      attempt: 4,
      error: RUT_MESSAGE,
      values,
    });
    expect(written()).toEqual([]);
  });

  it.each(["", "   ", "a".repeat(121)])("refuses the name %j", async (name) => {
    signedIn();

    const state = await createClientRecord(previous, form({ name, rut: "76.000.000-0" }));

    expect(state.error).toBe("Ingresa el nombre de la organización (máximo 120 caracteres).");
    expect(state.values).toEqual({ name, rut: "76.000.000-0" });
    expect(written()).toEqual([]);
  });

  it.each([
    [
      { code: "23505", message: "duplicate key value violates unique constraint" },
      "Ya existe una organización con ese nombre.",
    ],
    [{ code: "23514", message: 'violates check constraint "clients_rut_valid"' }, RUT_MESSAGE],
    [{ code: "23502", message: 'null value in column "rut"' }, RUT_MESSAGE],
    [
      { code: "23514", message: 'violates check constraint "clients_name_not_blank"' },
      "Ingresa el nombre de la organización (máximo 120 caracteres).",
    ],
    [
      { code: "42501", message: "new row violates row-level security policy" },
      "No tienes permiso para administrar clientes.",
    ],
  ])("explains the database answer %j", async (error, message) => {
    signedIn();
    result.mockReturnValue({ data: null, error, status: 400 });

    const state = await createClientRecord(previous, form(typed));

    expect(state).toEqual({ attempt: 4, error: message, values: typed });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports an unknown failure as a service problem and logs only its code", async () => {
    signedIn();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    result.mockReturnValue({
      data: null,
      error: { code: "XX000", message: "secret detail" },
      status: 500,
    });

    const state = await createClientRecord(previous, form(typed));

    expect(state.error).toBe(SERVICE);
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret detail");
  });

  it("asks for a new session when the token was rejected", async () => {
    signedIn();
    result.mockReturnValue({
      data: null,
      error: { code: "PGRST301", message: "JWT expired" },
      status: 401,
    });

    const state = await createClientRecord(previous, form(typed));

    expect(state.error).toBe("Tu sesión ya no es válida. Vuelve a iniciar sesión.");
  });

  it("sends a person without a session to log in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(createClientRecord(previous, form(typed))).rejects.toThrow("redirect:/login");
    expect(written()).toEqual([]);
  });

  it("reports an unreadable session as a service problem", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 0 },
    });

    const state = await createClientRecord(previous, form(typed));

    expect(state.error).toBe(SERVICE);
    expect(written()).toEqual([]);
  });
});

describe("updateClientRecord", () => {
  const typed = { id: CLIENT_ID, name: "Renombrada SA", rut: "12.345.678-5" };

  it("saves the same fields as the creation", async () => {
    signedIn();
    result.mockReturnValue({ data: [{ id: CLIENT_ID }], error: null, status: 200 });

    await expect(updateClientRecord(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      done: "Datos guardados.",
    });
    expect(calls.list).toContainEqual([
      "clients",
      "update",
      { name: "Renombrada SA", rut: "12345678-5" },
    ]);
    expect(calls.list).toContainEqual(["clients", "eq", "id", CLIENT_ID]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/clients", "layout");
  });

  it("refuses an invalid RUT without calling the database", async () => {
    signedIn();

    const state = await updateClientRecord(previous, form({ ...typed, rut: "12.345.678-4" }));

    expect(state.error).toBe(RUT_MESSAGE);
    expect(written()).toEqual([]);
  });

  it("explains a repeated organization name", async () => {
    signedIn();
    result.mockReturnValue({
      data: null,
      error: { code: "23505", message: "duplicate" },
      status: 409,
    });

    const state = await updateClientRecord(previous, form(typed));

    expect(state.error).toBe("Ya existe una organización con ese nombre.");
  });

  it("says so when the update changed nothing, as with a missing client or no permission", async () => {
    signedIn();
    result.mockReturnValue({ data: [], error: null, status: 200 });

    const state = await updateClientRecord(previous, form(typed));

    expect(state.error).toBe(
      "No se pudo guardar: el cliente ya no existe o no tienes permiso para editarlo.",
    );
  });
});

describe("createSite", () => {
  const typed = {
    clientId: CLIENT_ID,
    name: " Patio Norte ",
    address: " Calle 1 ",
    lat: "-33,45",
    lng: "-70.66",
  };

  it("saves the site of the client, with decimal commas accepted", async () => {
    signedIn();
    result.mockReturnValue({ data: { id: SITE_ID }, error: null, status: 201 });

    await expect(createSite(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      done: "Sitio creado.",
    });
    expect(written()).toEqual([
      [
        "sites",
        "insert",
        { client_id: CLIENT_ID, name: "Patio Norte", address: "Calle 1", lat: -33.45, lng: -70.66 },
      ],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith(`/ops/clients/${CLIENT_ID}`);
  });

  it("saves a site with neither address nor coordinates", async () => {
    signedIn();
    result.mockReturnValue({ data: { id: SITE_ID }, error: null, status: 201 });

    await createSite(
      previous,
      form({ clientId: CLIENT_ID, name: "Bodega", address: " ", lat: "", lng: "" }),
    );

    expect(written()).toEqual([
      [
        "sites",
        "insert",
        { client_id: CLIENT_ID, name: "Bodega", address: null, lat: null, lng: null },
      ],
    ]);
  });

  it.each([
    ["only the latitude", { lat: "-33.4", lng: "" }],
    ["only the longitude", { lat: "", lng: "-70.6" }],
    ["text", { lat: "north", lng: "-70.6" }],
    ["a latitude out of range", { lat: "91", lng: "-70.6" }],
    ["a latitude below range", { lat: "-90.5", lng: "-70.6" }],
    ["a longitude out of range", { lat: "-33.4", lng: "181" }],
    ["a longitude below range", { lat: "-33.4", lng: "-180.5" }],
    ["infinity", { lat: "Infinity", lng: "0" }],
  ])("refuses %s and keeps what was typed", async (_label, coordinates) => {
    signedIn();
    const values = { clientId: CLIENT_ID, name: "Bodega", address: "", ...coordinates };

    const state = await createSite(previous, form(values));

    expect(state).toEqual({
      attempt: 4,
      error: "Ingresa las dos coordenadas, latitud entre -90 y 90 y longitud entre -180 y 180.",
      values,
    });
    expect(written()).toEqual([]);
  });

  it("accepts the limits of the range", async () => {
    signedIn();
    result.mockReturnValue({ data: { id: SITE_ID }, error: null, status: 201 });

    const state = await createSite(
      previous,
      form({ clientId: CLIENT_ID, name: "Polo", address: "", lat: "-90", lng: "180" }),
    );

    expect(state.done).toBe("Sitio creado.");
  });

  it.each(["", "   ", "a".repeat(121)])("refuses the name %j", async (name) => {
    signedIn();

    const state = await createSite(previous, form({ ...typed, name }));

    expect(state.error).toBe("Ingresa el nombre del sitio (máximo 120 caracteres).");
    expect(written()).toEqual([]);
  });

  it.each([
    [
      { code: "23503", message: "violates foreign key constraint" },
      "Ese cliente ya no existe. Vuelve a cargar la lista.",
    ],
    [
      { code: "23514", message: 'violates check constraint "sites_coordinates_valid"' },
      "Ingresa las dos coordenadas, latitud entre -90 y 90 y longitud entre -180 y 180.",
    ],
    [
      { code: "23514", message: 'violates check constraint "sites_name_not_blank"' },
      "Ingresa el nombre del sitio (máximo 120 caracteres).",
    ],
    [
      { code: "42501", message: "row-level security" },
      "No tienes permiso para administrar clientes.",
    ],
  ])("explains the database answer %j", async (error, message) => {
    signedIn();
    result.mockReturnValue({ data: null, error, status: 400 });

    const state = await createSite(previous, form(typed));

    expect(state.error).toBe(message);
  });
});

describe("updateSite", () => {
  const typed = {
    id: SITE_ID,
    clientId: CLIENT_ID,
    name: "Patio Sur",
    address: "Calle 2",
    lat: "",
    lng: "",
  };

  it("changes the data but never the client", async () => {
    signedIn();
    result.mockReturnValue({ data: [{ id: SITE_ID }], error: null, status: 200 });

    await expect(updateSite(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      done: "Datos guardados.",
    });
    expect(calls.list).toContainEqual([
      "sites",
      "update",
      { name: "Patio Sur", address: "Calle 2", lat: null, lng: null },
    ]);
    expect(calls.list).toContainEqual(["sites", "eq", "id", SITE_ID]);
    expect(calls.list).toContainEqual(["sites", "eq", "client_id", CLIENT_ID]);
    expect(JSON.stringify(written())).not.toContain("client_id");
    expect(revalidatePath).toHaveBeenCalledWith(`/ops/clients/${CLIENT_ID}`, "layout");
  });

  it("says so when the update changed nothing, as with a missing site or no permission", async () => {
    signedIn();
    result.mockReturnValue({ data: [], error: null, status: 200 });

    const state = await updateSite(previous, form(typed));

    expect(state.error).toBe(
      "No se pudo guardar: el sitio ya no existe o no tienes permiso para editarlo.",
    );
  });

  it("refuses incomplete coordinates", async () => {
    signedIn();

    const state = await updateSite(previous, form({ ...typed, lat: "-33.4" }));

    expect(state.error).toContain("coordenadas");
    expect(written()).toEqual([]);
  });

  it("explains a refused move of the site", async () => {
    signedIn();
    result.mockReturnValue({
      data: null,
      error: { code: "LT317", message: "a site does not change client" },
      status: 400,
    });

    const state = await updateSite(previous, form(typed));

    expect(state.error).toBe("Un sitio no cambia de cliente.");
  });
});
