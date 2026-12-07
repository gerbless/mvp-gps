import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpsTripsPage from "../app/ops/trips/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({
  list: vi.fn(),
  active: vi.fn(),
  vehicles: vi.fn(),
  users: vi.fn(),
  calls: [] as unknown[][],
}));

// profiles are read by the guard; the trips of the list answer from the queued result and record
// how they were asked. The active trips, the vehicles and the users are what the assignment offers.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    rpc: async () => reads.users(),
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle }) }) };
      }
      const chain: unknown[][] = [["from", table]];
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        builder[method] = (...args: unknown[]) => {
          chain.push([method, ...args]);
          return builder;
        };
      }
      builder.then = (resolve: (value: unknown) => unknown) => {
        if (table === "vehicles") {
          return resolve(reads.vehicles());
        }
        if (chain.some(([method]) => method === "in")) {
          return resolve(reads.active());
        }
        reads.calls.push(...chain);
        return resolve(reads.list());
      };
      return builder;
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const REQUEST_ID = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const TRIP = {
  id: "7c1d1c2e-1f3a-4d57-9a53-0c6f2f3a8d22",
  code: "V-0001",
  status: "pendiente",
  created_at: "2026-12-07T10:00:00+00:00",
  driver_id: null,
  vehicle: null,
  request: {
    id: REQUEST_ID,
    pickup_at: "2026-12-10T12:30:00+00:00",
    origin_address: null,
    destination_address: "Ruta 5 km 20",
    client: { name: "Constructora Alfa" },
    origin: { name: "Bodega Sur", address: "Calle 1" },
    destination: null,
  },
};

function signedIn(role: string) {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: role === "cliente" ? "c1" : null, active: true },
    error: null,
    status: 200,
  });
}

const listed = (rows: unknown[]) =>
  reads.list.mockReturnValue({ data: rows, error: null, status: 200 });
const open = async () => renderToStaticMarkup(await OpsTripsPage());

const ok = (data: unknown) => ({ data, error: null, status: 200 });
const user = (id: string, full_name: string, role: string, active = true) => ({
  id,
  full_name,
  email: `${id}@example.com`,
  phone: null,
  role,
  client_id: null,
  organization: null,
  active,
  password_chosen: true,
});

beforeEach(() => {
  reads.active.mockReturnValue(ok([]));
  reads.vehicles.mockReturnValue(ok([]));
  reads.users.mockReturnValue(ok([]));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  reads.calls.length = 0;
});

describe("trip list", () => {
  it("shows each trip with its code, state, client, route and pickup in Santiago time", async () => {
    signedIn("operaciones");
    listed([TRIP]);

    const html = await open();

    expect(html).toContain("V-0001");
    expect(html).toContain("Pendiente");
    expect(html).toContain("Constructora Alfa");
    expect(html).toContain("Bodega Sur → Ruta 5 km 20");
    expect(html).toContain("10-12-2026 09:30");
  });

  it("links each trip to its request", async () => {
    signedIn("operaciones");
    listed([TRIP]);

    expect(await open()).toContain(`href="/ops/requests/${REQUEST_ID}"`);
  });

  it("links the code of each trip to its detail", async () => {
    signedIn("operaciones");
    listed([TRIP]);

    expect(await open()).toMatch(
      new RegExp(`<a [^>]*href="/ops/trips/${TRIP.id}"[^>]*>V-0001</a>`),
    );
  });

  it("asks for the newest trips first and no more than one hundred", async () => {
    signedIn("operaciones");
    listed([TRIP]);

    await open();

    expect(reads.calls).toContainEqual(["from", "trips"]);
    expect(reads.calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(reads.calls).toContainEqual(["limit", 100]);
  });

  it("keeps the order it was given", async () => {
    signedIn("operaciones");
    listed([TRIP, { ...TRIP, id: "t2", code: "V-0000" }]);

    const html = await open();

    expect(html.indexOf("V-0001")).toBeLessThan(html.indexOf("V-0000"));
  });

  it("says there are no trips when there are none", async () => {
    signedIn("operaciones");
    listed([]);

    const html = await open();

    expect(html).toContain("Aún no hay viajes.");
    expect(html).not.toContain("<table");
  });

  it("tells that only the newest are shown when the limit is reached", async () => {
    signedIn("operaciones");
    listed(Array.from({ length: 100 }, (_, index) => ({ ...TRIP, id: `t${index}` })));

    expect(await open()).toContain("Se muestran los 100 viajes más nuevos.");
  });

  it("does not tell it when there are fewer", async () => {
    signedIn("operaciones");
    listed([TRIP]);

    expect(await open()).not.toContain("Se muestran los");
  });

  it("writes a state it does not know as it came", async () => {
    signedIn("operaciones");
    listed([{ ...TRIP, status: "en_revision" }]);

    expect(await open()).toContain("en_revision");
  });

  it("shows a dash for the client and route of a trip whose request cannot be read", async () => {
    signedIn("operaciones");
    listed([{ ...TRIP, request: null }]);

    const html = await open();

    expect(html).toContain("V-0001");
    expect(html).not.toContain("Constructora Alfa");
    expect(html).not.toContain("/ops/requests/");
  });

  it("shows the unavailable notice, not an empty list, when the read fails", async () => {
    signedIn("operaciones");
    reads.list.mockReturnValue({ data: null, error: { code: "XX000" }, status: 500 });

    const html = await open();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Aún no hay viajes.");
  });
});

describe("assigning from the trip list", () => {
  const DRIVER_ID = "1c0c2b1f-7a3e-4e68-8b64-1d7a3a4b9e22";
  const free = () => {
    reads.users.mockReturnValue(
      ok([
        user(DRIVER_ID, "Ana Pérez", "conductor"),
        user("busy-driver", "Beto Busy", "conductor"),
        user("off-driver", "Carla Off", "conductor", false),
        user("ops", "Operaciones", "operaciones"),
      ]),
    );
    reads.vehicles.mockReturnValue(
      ok([
        { id: "free-vehicle", plate: "FREE11", kind: "camion", active: true },
        { id: "busy-vehicle", plate: "BUSY22", kind: "camion", active: true },
        { id: "off-vehicle", plate: "OFF333", kind: "camion", active: false },
      ]),
    );
    reads.active.mockReturnValue(ok([{ driver_id: "busy-driver", vehicle_id: "busy-vehicle" }]));
  };

  it("offers a pending trip the free drivers and vehicles to choose from", async () => {
    signedIn("operaciones");
    listed([TRIP]);
    free();

    const html = await open();

    expect(html).toContain(`name="tripId" value="${TRIP.id}"`);
    expect(html).toContain("Ana Pérez");
    expect(html).toContain("FREE11");
    expect(html).toContain("Asignar");
  });

  it("does not offer a busy, an inactive or a non-driver person, nor a busy or inactive vehicle", async () => {
    signedIn("operaciones");
    listed([TRIP]);
    free();

    const html = await open();

    for (const hidden of ["Beto Busy", "Carla Off", "Operaciones", "BUSY22", "OFF333"]) {
      expect(html).not.toContain(hidden);
    }
  });

  it("shows the driver and plate of an assigned trip and no form", async () => {
    signedIn("operaciones");
    listed([{ ...TRIP, status: "asignado", driver_id: DRIVER_ID, vehicle: { plate: "FREE11" } }]);
    free();

    const html = await open();

    expect(html).toContain("Ana Pérez · FREE11");
    expect(html).not.toContain('name="tripId"');
  });

  it("offers no form for a trip that is not pending", async () => {
    signedIn("operaciones");
    listed([{ ...TRIP, status: "cancelado" }]);
    free();

    expect(await open()).not.toContain('name="tripId"');
  });

  it("says when there is no free driver or no free vehicle", async () => {
    signedIn("operaciones");
    listed([TRIP]);
    free();
    reads.active.mockReturnValue(
      ok([
        { driver_id: DRIVER_ID, vehicle_id: null },
        { driver_id: "busy-driver", vehicle_id: null },
      ]),
    );

    expect(await open()).toContain("No hay conductores disponibles.");

    reads.active.mockReturnValue(
      ok([
        { driver_id: null, vehicle_id: "free-vehicle" },
        { driver_id: null, vehicle_id: "busy-vehicle" },
      ]),
    );

    expect(await open()).toContain("No hay vehículos disponibles.");
  });

  it("keeps the list and offers no form when the free resources cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn("operaciones");
    listed([TRIP]);
    free();
    reads.active.mockReturnValue({ data: null, error: { code: "XX000" }, status: 500 });

    const html = await open();

    expect(html).toContain("V-0001");
    expect(html).toContain("No pudimos leer los conductores y vehículos disponibles.");
    expect(html).not.toContain('name="tripId"');
  });
});

describe("access to the trip list", () => {
  it("shows the unavailable notice, and reads no trip, when the session cannot be checked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 500, message: "down" } });
    listed([TRIP]);

    const html = await open();

    expect(html).toContain("Servicio no disponible");
    expect(reads.calls).toEqual([]);
  });

  it("sends a person without a session to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(open()).rejects.toThrow("redirect:/login");
  });

  it.each([
    ["a client", "cliente"],
    ["a driver", "conductor"],
  ])("sends %s away without reading any trip", async (_label, role) => {
    signedIn(role);
    listed([TRIP]);

    await expect(open()).rejects.toThrow("redirect:/");
    expect(reads.calls).toEqual([]);
  });
});
