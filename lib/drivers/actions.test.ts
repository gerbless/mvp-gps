import { afterEach, describe, expect, it, vi } from "vitest";
import { assignVehicle, unassignVehicle, type DriverVehicleState } from "./actions";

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
      for (const method of ["insert", "update", "select", "eq", "is", "single", "maybeSingle"]) {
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

const previous: DriverVehicleState = { attempt: 3 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const CHOOSE = "Elige un vehículo.";
const GONE = "No se pudo asignar: el vehículo o el conductor ya no existe.";
const DRIVER = "00000000-0000-0000-0000-0000000000d1";
const VEHICLE = "00000000-0000-0000-0000-0000000000f1";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "ops" } }, error: null });
const written = () => calls.list.filter(([, method]) => method === "insert" || method === "update");
const ok = (data: unknown) => ({ data, error: null, status: 200 });
const failed = (code: string, status = 400) => ({ data: null, error: { code }, status });

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  calls.list.length = 0;
});

describe("assignVehicle", () => {
  const chosen = { driverId: DRIVER, vehicleId: VEHICLE };

  it("gives the driver an active vehicle and nothing else", async () => {
    signedIn();
    result.mockReturnValueOnce(ok({ active: true })).mockReturnValueOnce(ok({ id: "a1" }));

    await expect(assignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      done: "Vehículo asignado.",
    });
    expect(written()).toEqual([
      ["driver_vehicle_assignments", "insert", { driver_id: DRIVER, vehicle_id: VEHICLE }],
    ]);
    expect(calls.list).toContainEqual(["vehicles", "eq", "id", VEHICLE]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/drivers", "layout");
  });

  it.each([
    ["no vehicle", { driverId: DRIVER, vehicleId: "" }],
    ["a vehicle that is not an id", { driverId: DRIVER, vehicleId: "camion" }],
  ])("asks to choose a vehicle when given %s, without calling the database", async (_l, values) => {
    signedIn();

    await expect(assignVehicle(previous, form(values))).resolves.toEqual({
      attempt: 4,
      error: CHOOSE,
    });
    expect(calls.list).toEqual([]);
  });

  it("refuses a driver that is not an id", async () => {
    signedIn();

    await expect(
      assignVehicle(previous, form({ driverId: "nadie", vehicleId: VEHICLE })),
    ).resolves.toEqual({ attempt: 4, error: SERVICE });
    expect(calls.list).toEqual([]);
  });

  it("refuses a vehicle that is no longer active", async () => {
    signedIn();
    result.mockReturnValueOnce(ok({ active: false }));

    await expect(assignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: "Ese vehículo está desactivado. Actívalo antes de asignarlo.",
    });
    expect(written()).toEqual([]);
  });

  it("explains a vehicle that no longer exists", async () => {
    signedIn();
    result.mockReturnValueOnce(ok(null));

    await expect(assignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: GONE,
    });
    expect(written()).toEqual([]);
  });

  it("reports the service as unavailable when the vehicle cannot be read", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    result.mockReturnValueOnce(failed("PGRST000", 500));

    await expect(assignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
    });
    expect(written()).toEqual([]);
  });

  it.each([
    ["23505", 409, "El conductor ya tiene ese vehículo."],
    ["23503", 409, GONE],
    ["42501", 403, "No tienes permiso para asignar vehículos."],
    ["22P02", 400, CHOOSE],
    ["PGRST301", 401, "Tu sesión ya no es válida. Vuelve a iniciar sesión."],
  ])("explains the database answer %s", async (code, status, message) => {
    signedIn();
    result.mockReturnValueOnce(ok({ active: true })).mockReturnValueOnce(failed(code, status));

    await expect(assignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: message,
    });
  });

  it("does not reveal what the database said about an unknown failure", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    result.mockReturnValueOnce(ok({ active: true })).mockReturnValueOnce({
      data: null,
      error: { code: "XX000", message: "secret detail" },
      status: 500,
    });

    const state = await assignVehicle(previous, form(chosen));

    expect(state.error).toBe(SERVICE);
    expect(JSON.stringify(state)).not.toContain("secret detail");
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(assignVehicle(previous, form(chosen))).rejects.toThrow("redirect:/login");
    expect(calls.list).toEqual([]);
  });

  it("reports the service as unavailable when the session cannot be read", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 500 } });

    await expect(assignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
    });
    expect(calls.list).toEqual([]);
  });
});

describe("unassignVehicle", () => {
  const chosen = { driverId: DRIVER, vehicleId: VEHICLE };

  it("closes only the open assignment of that driver and vehicle", async () => {
    signedIn();
    result.mockReturnValueOnce(ok([{ id: "a1" }]));

    await expect(unassignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      done: "Vehículo quitado.",
    });
    expect(written()).toEqual([
      ["driver_vehicle_assignments", "update", { unassigned_at: expect.any(String) }],
    ]);
    expect(calls.list).toContainEqual(["driver_vehicle_assignments", "eq", "driver_id", DRIVER]);
    expect(calls.list).toContainEqual(["driver_vehicle_assignments", "eq", "vehicle_id", VEHICLE]);
    expect(calls.list).toContainEqual(["driver_vehicle_assignments", "is", "unassigned_at", null]);
    expect(revalidatePath).toHaveBeenCalledWith("/ops/drivers", "layout");
  });

  it.each([
    ["a driver that is not an id", { driverId: "x", vehicleId: VEHICLE }],
    ["a vehicle that is not an id", { driverId: DRIVER, vehicleId: "x" }],
    ["nothing", {}],
  ])("refuses %s without calling the database", async (_l, values) => {
    signedIn();

    await expect(unassignVehicle(previous, form(values))).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
    });
    expect(calls.list).toEqual([]);
  });

  it("explains that an unfinished trip uses the vehicle", async () => {
    signedIn();
    result.mockReturnValueOnce(failed("LT304", 400));

    await expect(unassignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: "No se puede quitar: hay un viaje sin terminar con este vehículo.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([[[]], [null]])(
    "says the assignment no longer existed when nothing changed (%j)",
    async (rows) => {
      signedIn();
      result.mockReturnValueOnce(ok(rows));

      await expect(unassignVehicle(previous, form(chosen))).resolves.toEqual({
        attempt: 4,
        error: "No se pudo quitar: la asignación ya no existía o no tienes permiso.",
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["42501", 403, "No tienes permiso para asignar vehículos."],
    ["PGRST301", 401, "Tu sesión ya no es válida. Vuelve a iniciar sesión."],
  ])("explains the database answer %s", async (code, status, message) => {
    signedIn();
    result.mockReturnValueOnce(failed(code, status));

    await expect(unassignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: message,
    });
  });

  it("does not reveal what the database said about an unknown failure", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    result.mockReturnValueOnce({
      data: null,
      error: { code: "XX000", message: "secret detail" },
      status: 500,
    });

    const state = await unassignVehicle(previous, form(chosen));

    expect(state.error).toBe(SERVICE);
    expect(JSON.stringify(state)).not.toContain("secret detail");
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(unassignVehicle(previous, form(chosen))).rejects.toThrow("redirect:/login");
    expect(calls.list).toEqual([]);
  });

  it("reports the service as unavailable when the session cannot be read", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 500 } });

    await expect(unassignVehicle(previous, form(chosen))).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
    });
    expect(calls.list).toEqual([]);
  });
});
