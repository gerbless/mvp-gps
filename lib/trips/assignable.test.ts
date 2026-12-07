import { afterEach, describe, expect, it, vi } from "vitest";
import { listAssignable } from "./assignable";

const listUsers = vi.hoisted(() => vi.fn());
const listVehicles = vi.hoisted(() => vi.fn());
const logAuthFailure = vi.hoisted(() => vi.fn());

vi.mock("../users/list", () => ({ listUsers }));
vi.mock("../vehicles/read", () => ({ listVehicles }));
vi.mock("../auth/errors", () => ({ logAuthFailure }));

const user = (id: string, name: string, role: string, active = true) => ({
  id,
  full_name: name,
  email: `${id}@example.com`,
  phone: null,
  role,
  client_id: null,
  organization: null,
  active,
  password_chosen: true,
});
const vehicle = (id: string, plate: string, active = true) => ({
  id,
  plate,
  kind: "camion",
  active,
});

// A query builder that records each call and answers with the given result.
function supabase(result: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "in"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve(result);
  return {
    calls,
    client: { from: (table: string) => (calls.push(["from", table]), builder) } as never,
  };
}

const USERS = [
  user("d1", "Ana", "conductor"),
  user("d2", "Beto", "conductor"),
  user("d3", "Carla", "conductor", false),
  user("o1", "Operaciones", "operaciones"),
  user("c1", "Cliente", "cliente"),
];
const VEHICLES = [vehicle("v1", "AAA111"), vehicle("v2", "BBB222"), vehicle("v3", "CCC333", false)];

afterEach(() => {
  vi.resetAllMocks();
});

describe("listAssignable", () => {
  it("offers the active drivers and vehicles with no other active trip", async () => {
    listUsers.mockResolvedValue(USERS);
    listVehicles.mockResolvedValue(VEHICLES);
    const { calls, client } = supabase({
      data: [{ driver_id: "d2", vehicle_id: "v2" }],
      error: null,
      status: 200,
    });

    const result = await listAssignable(client);

    expect(result).toEqual({
      drivers: [{ id: "d1", name: "Ana" }],
      vehicles: [{ id: "v1", plate: "AAA111" }],
      names: { d1: "Ana", d2: "Beto", d3: "Carla" },
    });
    expect(calls).toEqual([
      ["from", "trips"],
      ["select", "driver_id, vehicle_id"],
      ["in", "status", ["aceptado", "en_origen", "en_transito", "en_destino"]],
    ]);
  });

  it("is null when the users cannot be read, and reads nothing else", async () => {
    listUsers.mockResolvedValue(null);
    listVehicles.mockResolvedValue(VEHICLES);
    const { client } = supabase({ data: [], error: null, status: 200 });

    expect(await listAssignable(client)).toBeNull();
  });

  it("is null when the vehicles cannot be read", async () => {
    listUsers.mockResolvedValue(USERS);
    listVehicles.mockResolvedValue(null);
    const { client } = supabase({ data: [], error: null, status: 200 });

    expect(await listAssignable(client)).toBeNull();
  });

  it("is null, not everything, when the active trips cannot be read, and logs only the code", async () => {
    listUsers.mockResolvedValue(USERS);
    listVehicles.mockResolvedValue(VEHICLES);
    const { client } = supabase({
      data: null,
      error: { code: "XX000", message: "secret" },
      status: 500,
    });

    expect(await listAssignable(client)).toBeNull();
    expect(logAuthFailure).toHaveBeenCalledWith("list-active-trips", {
      name: "XX000",
      status: 500,
    });
    expect(JSON.stringify(logAuthFailure.mock.calls)).not.toContain("secret");
  });

  it("offers everyone active when no trip is active", async () => {
    listUsers.mockResolvedValue(USERS);
    listVehicles.mockResolvedValue(VEHICLES);
    const { client } = supabase({ data: [], error: null, status: 200 });

    const result = await listAssignable(client);

    expect(result?.drivers.map((driver) => driver.id)).toEqual(["d1", "d2"]);
    expect(result?.vehicles.map((item) => item.id)).toEqual(["v1", "v2"]);
  });
});
