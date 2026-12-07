import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLATE_HINT, PLATE_PATTERN } from "../lib/vehicles/plate";
import VehiclePage from "../app/ops/vehicles/[id]/page";
import VehiclesPage from "../app/ops/vehicles/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({ vehicles: vi.fn(), vehicle: vi.fn() }));

// profiles read by the guard; vehicles answer from the queued results.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => ({
      select: () =>
        table === "profiles"
          ? { eq: () => ({ maybeSingle }) }
          : { order: reads.vehicles, eq: () => ({ maybeSingle: reads.vehicle }) },
    }),
  }),
}));
vi.mock("@/lib/vehicles/actions", () => ({
  createVehicle: vi.fn(),
  updateVehicle: vi.fn(),
  setVehicleActive: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const TRUCK = {
  id: "00000000-0000-0000-0000-0000000000f1",
  plate: "AB-1234",
  kind: "camion",
  active: true,
};
const TRAILER = {
  id: "00000000-0000-0000-0000-0000000000f2",
  plate: "CD5678",
  kind: "semirremolque",
  active: false,
};

function signedIn(role = "operaciones") {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: null, active: true },
    error: null,
    status: 200,
  });
  reads.vehicles.mockResolvedValue({ data: [TRUCK, TRAILER], error: null, status: 200 });
  reads.vehicle.mockResolvedValue({ data: TRUCK, error: null, status: 200 });
}

const list = async () => renderToStaticMarkup(await VehiclesPage());
const detail = async (id = TRUCK.id) =>
  renderToStaticMarkup(await VehiclePage({ params: Promise.resolve({ id }) }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("plate field", () => {
  it("tells the browser the format, in the form to create and in the form to edit", async () => {
    signedIn();

    for (const html of [await list(), await detail()]) {
      expect(html).toContain(`pattern="${PLATE_PATTERN}"`);
      expect(html).toContain(`title="${PLATE_HINT}"`);
      expect(html).toContain("required");
    }
  });
});

describe("vehicles list", () => {
  it("shows each vehicle with its kind and state, active or not, and a form to create one", async () => {
    signedIn();

    const html = await list();

    expect(html).toContain("AB-1234");
    expect(html).toContain("CD5678");
    expect(html).toContain("Camión");
    expect(html).toContain("Semirremolque");
    expect(html).toContain("Activo");
    expect(html).toContain("Inactivo");
    expect(html).toContain(`href="/ops/vehicles/${TRUCK.id}"`);
    expect(html).toContain(`href="/ops/vehicles/${TRAILER.id}"`);
    expect(html).toContain('name="plate"');
    expect(html).toContain('name="kind"');
    expect(html).toContain("Crear vehículo");
  });

  it("offers the three kinds, each with its name", async () => {
    signedIn();

    const html = await list();

    for (const [value, label] of [
      ["camion", "Camión"],
      ["tracto", "Tracto"],
      ["semirremolque", "Semirremolque"],
    ]) {
      expect(html).toContain(`<option value="${value}">${label}</option>`);
    }
  });

  it("says so when there are no vehicles", async () => {
    signedIn();
    reads.vehicles.mockResolvedValue({ data: [], error: null, status: 200 });

    const html = await list();

    expect(html).toContain("Aún no hay vehículos.");
    expect(html).toContain("Crear vehículo");
  });

  it.each(["cliente", "conductor"])("sends a %s home without reading vehicles", async (role) => {
    signedIn(role);

    await expect(list()).rejects.toThrow(/redirect:/);
    expect(reads.vehicles).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(list()).rejects.toThrow("redirect:/login");
  });

  it("reports a failed read as unavailable, not as an empty list", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.vehicles.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    const html = await list();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Aún no hay vehículos.");
  });
});

describe("vehicle page", () => {
  it("shows the plate and the kind of the vehicle in a form, and the way to deactivate it", async () => {
    signedIn();

    const html = await detail();

    expect(html).toContain('value="AB-1234"');
    expect(html).toContain('<option value="camion" selected="">Camión</option>');
    expect(html).toContain("Guardar cambios");
    expect(html).toContain(`name="id" value="${TRUCK.id}"`);
    expect(html).toContain('name="active" value="false"');
    expect(html).toContain("Desactivar");
    expect(html).toContain('href="/ops/vehicles"');
  });

  it("offers to reactivate an inactive vehicle", async () => {
    signedIn();
    reads.vehicle.mockResolvedValue({ data: TRAILER, error: null, status: 200 });

    const html = await detail(TRAILER.id);

    expect(html).toContain('name="active" value="true"');
    expect(html).toContain("Reactivar");
    expect(html).toContain("Inactivo");
  });

  it("gives every input its own id and each label points to one", async () => {
    signedIn();

    const html = await detail();
    const ids = [...html.matchAll(/<(?:input|select)[^>]*\sid="([^"]+)"/g)].map(
      (match) => match[1],
    );
    const labelled = [...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((match) => match[1]);

    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    expect(labelled.sort()).toEqual([...ids].sort());
  });

  it("is not found for an id that is not a vehicle", async () => {
    signedIn();
    reads.vehicle.mockResolvedValue({ data: null, error: null, status: 200 });

    await expect(detail()).rejects.toThrow("not-found");
    reads.vehicle.mockClear();
    reads.vehicle.mockResolvedValue({ data: TRUCK, error: null, status: 200 });
    await expect(detail("not-a-uuid")).rejects.toThrow("not-found");
    expect(reads.vehicle).not.toHaveBeenCalled();
  });

  it("reports a failed read as unavailable, not as missing", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.vehicle.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    expect(await detail()).toContain("Servicio no disponible");
  });

  it.each(["cliente", "conductor"])("sends a %s home without reading the vehicle", async (role) => {
    signedIn(role);

    await expect(detail()).rejects.toThrow(/redirect:/);
    expect(reads.vehicle).not.toHaveBeenCalled();
  });
});
