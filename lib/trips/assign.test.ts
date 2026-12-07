import { afterEach, describe, expect, it, vi } from "vitest";
import { assignTrip, type AssignState } from "./assign";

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
const DRIVER = "1c0c2b1f-7a3e-4e68-8b64-1d7a3a4b9e22";
const VEHICLE = "2d1d3c20-8b4f-4f79-9c75-2e8b4b5caf33";
const previous: AssignState = { attempt: 3 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
};
const FIELDS = { tripId: TRIP, driverId: DRIVER, vehicleId: VEHICLE };
const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
const accepted = () => rpc.mockResolvedValue({ data: "asignado", error: null, status: 200 });
const refused = (code: string, status = 400) =>
  rpc.mockResolvedValue({ data: null, error: { code, message: "secret" }, status });
const assign = (fields: Record<string, string> = FIELDS) => assignTrip(previous, form(fields));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("assignTrip", () => {
  it("assigns through the database and refreshes the trips", async () => {
    signedIn();
    accepted();

    const state = await assign();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("assign_trip", {
      p_trip_id: TRIP,
      p_driver_id: DRIVER,
      p_vehicle_id: VEHICLE,
    });
    expect(state).toEqual({ attempt: 4, done: "Viaje asignado." });
    expect(revalidatePath).toHaveBeenCalledWith("/ops/trips", "page");
  });

  it.each([
    ["no trip", { ...FIELDS, tripId: "" }, "No encontramos el viaje."],
    ["a trip that is not an id", { ...FIELDS, tripId: "x" }, "No encontramos el viaje."],
    ["no driver", { ...FIELDS, driverId: "" }, "Elige un conductor."],
    ["a driver that is not an id", { ...FIELDS, driverId: "x" }, "Elige un conductor."],
    ["no vehicle", { ...FIELDS, vehicleId: "" }, "Elige un vehículo."],
    ["a vehicle that is not an id", { ...FIELDS, vehicleId: "x" }, "Elige un vehículo."],
  ])("refuses %s without asking the database", async (_name, fields, error) => {
    signedIn();

    expect(await assign(fields)).toEqual({ attempt: 4, error });
    expect(rpc).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });

  it("sends a person without a session to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(assign()).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not ask when the session cannot be read", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 500, message: "down" } });

    expect(await assign()).toEqual({ attempt: 4, error: SERVICE });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["LT701", "No encontramos el viaje."],
    ["LT702", "Este viaje ya no se puede asignar."],
    ["LT703", "El conductor ya no está disponible. Elige otro."],
    ["LT704", "El vehículo ya no está disponible. Elige otro."],
    ["42501", "No tienes permiso para asignar viajes."],
  ])("says what %s means and refreshes nothing it did not change", async (code, message) => {
    signedIn();
    refused(code);

    expect(await assign()).toEqual({ attempt: 4, error: message });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
    expect(logAuthFailure).not.toHaveBeenCalled();
  });

  it("refreshes the list when the trip is no longer assignable", async () => {
    signedIn();
    refused("LT702");

    await assign();

    expect(revalidatePath).toHaveBeenCalledWith("/ops/trips", "page");
  });

  it("tells a rejected session apart from a failure", async () => {
    signedIn();
    refused("PGRST301", 401);

    expect(await assign()).toEqual({ attempt: 4, error: SESSION });
  });

  it("hides what it does not know and logs only the code", async () => {
    signedIn();
    refused("XX000", 500);

    expect(await assign()).toEqual({ attempt: 4, error: SERVICE });
    expect(logAuthFailure).toHaveBeenCalledWith("assign-trip", { name: "XX000", status: 500 });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });
});
