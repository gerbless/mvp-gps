import { afterEach, describe, expect, it, vi } from "vitest";
import { createVehicle, setVehicleActive, updateVehicle, type VehicleState } from "./actions";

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

const previous: VehicleState = { attempt: 3 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const PLATE_MESSAGE =
  "Ingresa una patente de 5 a 8 letras o números, por ejemplo AB-1234 o ABCD12.";
const KIND_MESSAGE = "Elige el tipo de vehículo.";
const VEHICLE_ID = "00000000-0000-0000-0000-0000000000f1";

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

describe("createVehicle", () => {
  const typed = { plate: "  ab-1234 ", kind: "camion" };

  it("saves the trimmed plate as typed and the kind", async () => {
    signedIn();
    result.mockReturnValue({ data: { id: VEHICLE_ID }, error: null, status: 201 });

    await expect(createVehicle(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      done: "Vehículo creado.",
    });
    expect(written()).toEqual([["vehicles", "insert", { plate: "AB-1234", kind: "camion" }]]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/vehicles");
  });

  it.each([
    ["no plate", { plate: "", kind: "camion" }, PLATE_MESSAGE],
    ["a blank plate", { plate: "   ", kind: "camion" }, PLATE_MESSAGE],
    ["a plate with no letter or digit", { plate: " - . ", kind: "camion" }, PLATE_MESSAGE],
    ["a plate of 4 characters", { plate: "AB-12", kind: "camion" }, PLATE_MESSAGE],
    ["a plate of 9 characters", { plate: "ABCD-12345", kind: "camion" }, PLATE_MESSAGE],
    ["a plate with a symbol", { plate: "AB#1234", kind: "camion" }, PLATE_MESSAGE],
    ["no kind", { plate: "AB1234", kind: "" }, KIND_MESSAGE],
    ["an unknown kind", { plate: "AB1234", kind: "moto" }, KIND_MESSAGE],
  ])(
    "refuses %s without calling the database and keeps what was typed",
    async (_label, values, message) => {
      signedIn();

      await expect(createVehicle(previous, form(values))).resolves.toEqual({
        attempt: 4,
        error: message,
        values,
      });
      expect(written()).toEqual([]);
    },
  );

  it.each(["camion", "tracto", "semirremolque"])("accepts the kind %s", async (kind) => {
    signedIn();
    result.mockReturnValue({ data: { id: VEHICLE_ID }, error: null, status: 201 });

    await expect(createVehicle(previous, form({ plate: "AB1234", kind }))).resolves.toMatchObject({
      done: "Vehículo creado.",
    });
  });

  it.each([
    ["AB-12 3", "AB-12 3"],
    ["abcd1234", "ABCD1234"],
  ])("accepts the plate %j at the edge of the length and saves %j", async (plate, saved) => {
    signedIn();
    result.mockReturnValue({ data: { id: VEHICLE_ID }, error: null, status: 201 });

    await expect(createVehicle(previous, form({ plate, kind: "camion" }))).resolves.toMatchObject({
      done: "Vehículo creado.",
    });
    expect(written()).toEqual([["vehicles", "insert", { plate: saved, kind: "camion" }]]);
  });

  it("explains a repeated plate", async () => {
    signedIn();
    result.mockReturnValue({ data: null, error: { code: "23505" }, status: 409 });

    await expect(createVehicle(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      error: "Ya existe un vehículo con esa patente.",
      values: typed,
    });
  });

  it("explains a plate the database refuses", async () => {
    signedIn();
    result.mockReturnValue({
      data: null,
      error: { code: "23514", message: 'violates check constraint "vehicles_plate_not_blank"' },
      status: 400,
    });

    await expect(createVehicle(previous, form(typed))).resolves.toMatchObject({
      error: PLATE_MESSAGE,
    });
  });

  it("explains a missing permission", async () => {
    signedIn();
    result.mockReturnValue({ data: null, error: { code: "42501" }, status: 403 });

    await expect(createVehicle(previous, form(typed))).resolves.toMatchObject({
      error: "No tienes permiso para administrar vehículos.",
    });
  });

  it("asks to sign in again when the session is refused", async () => {
    signedIn();
    result.mockReturnValue({ data: null, error: { code: "PGRST301" }, status: 401 });

    await expect(createVehicle(previous, form(typed))).resolves.toMatchObject({
      error: "Tu sesión ya no es válida. Vuelve a iniciar sesión.",
    });
  });

  it("does not reveal what the database said about an unknown failure", async () => {
    signedIn();
    result.mockReturnValue({
      data: null,
      error: { code: "XX000", message: "secret detail" },
      status: 500,
    });

    const state = await createVehicle(previous, form(typed));

    expect(state.error).toBe(SERVICE);
    expect(JSON.stringify(state)).not.toContain("secret detail");
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(createVehicle(previous, form(typed))).rejects.toThrow("redirect:/login");
    expect(written()).toEqual([]);
  });

  it("reports the service as unavailable when the session cannot be read", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 500 } });

    await expect(createVehicle(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
      values: typed,
    });
    expect(written()).toEqual([]);
  });
});

describe("updateVehicle", () => {
  const typed = { id: VEHICLE_ID, plate: " cd-5678 ", kind: "tracto" };

  it("changes the plate and the kind of that vehicle only", async () => {
    signedIn();
    result.mockReturnValue({ data: [{ id: VEHICLE_ID }], error: null, status: 200 });

    await expect(updateVehicle(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      done: "Datos guardados.",
    });
    expect(written()).toEqual([["vehicles", "update", { plate: "CD-5678", kind: "tracto" }]]);
    expect(calls.list).toContainEqual(["vehicles", "eq", "id", VEHICLE_ID]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/vehicles", "layout");
  });

  it("never changes whether the vehicle is active", async () => {
    signedIn();
    result.mockReturnValue({ data: [{ id: VEHICLE_ID }], error: null, status: 200 });

    await updateVehicle(previous, form({ ...typed, active: "false" }));

    expect(written()).toEqual([["vehicles", "update", { plate: "CD-5678", kind: "tracto" }]]);
  });

  it("explains a plate of another vehicle", async () => {
    signedIn();
    result.mockReturnValue({ data: null, error: { code: "23505" }, status: 409 });

    await expect(updateVehicle(previous, form(typed))).resolves.toMatchObject({
      error: "Ya existe un vehículo con esa patente.",
      values: typed,
    });
  });

  it("does not claim it saved when no row changed", async () => {
    signedIn();
    result.mockReturnValue({ data: [], error: null, status: 200 });

    await expect(updateVehicle(previous, form(typed))).resolves.toEqual({
      attempt: 4,
      error: "No se pudo guardar: el vehículo ya no existe o no tienes permiso para editarlo.",
      values: typed,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["a blank plate", { ...typed, plate: " " }, PLATE_MESSAGE],
    ["a plate that is too short", { ...typed, plate: "AB12" }, PLATE_MESSAGE],
    ["a plate with a symbol", { ...typed, plate: "CD#5678" }, PLATE_MESSAGE],
    ["an unknown kind", { ...typed, kind: "moto" }, KIND_MESSAGE],
  ])("refuses %s without calling the database", async (_label, values, message) => {
    signedIn();

    await expect(updateVehicle(previous, form(values))).resolves.toEqual({
      attempt: 4,
      error: message,
      values,
    });
    expect(written()).toEqual([]);
  });
});

describe("setVehicleActive", () => {
  it.each([
    ["false", false, "Vehículo desactivado."],
    ["true", true, "Vehículo activado."],
  ])("sets active to %s and nothing else", async (value, active, done) => {
    signedIn();
    result.mockReturnValue({ data: [{ id: VEHICLE_ID }], error: null, status: 200 });

    await expect(
      setVehicleActive(previous, form({ id: VEHICLE_ID, active: value })),
    ).resolves.toEqual({
      attempt: 4,
      done,
    });
    expect(written()).toEqual([["vehicles", "update", { active }]]);
    expect(calls.list).toContainEqual(["vehicles", "eq", "id", VEHICLE_ID]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/vehicles", "layout");
  });

  it.each(["", "yes", "1"])("refuses the value %j without calling the database", async (value) => {
    signedIn();

    await expect(
      setVehicleActive(previous, form({ id: VEHICLE_ID, active: value })),
    ).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
    });
    expect(written()).toEqual([]);
  });

  it("does not claim it changed when no row changed", async () => {
    signedIn();
    result.mockReturnValue({ data: [], error: null, status: 200 });

    await expect(
      setVehicleActive(previous, form({ id: VEHICLE_ID, active: "false" })),
    ).resolves.toEqual({
      attempt: 4,
      error: "No se pudo guardar: el vehículo ya no existe o no tienes permiso para editarlo.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
