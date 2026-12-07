import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import DriverPage from "../app/ops/drivers/[id]/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({
  users: vi.fn(),
  held: vi.fn(),
  vehicles: vi.fn(),
  heldFilter: vi.fn(),
}));

// profiles read by the guard; accounts, held vehicles and all vehicles answer from the queued results.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    rpc: reads.users,
    from: (table: string) => ({
      select: (columns: string) => {
        if (table === "profiles") return { eq: () => ({ maybeSingle }) };
        if (table === "vehicles") return { order: reads.vehicles };
        reads.heldFilter(table, columns);
        return {
          eq: (column: string, value: string) => ({
            is: (flag: string, none: unknown) => {
              reads.heldFilter(column, value, flag, none);
              return reads.held();
            },
          }),
        };
      },
    }),
  }),
}));
vi.mock("@/lib/drivers/actions", () => ({ assignVehicle: vi.fn(), unassignVehicle: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const ANA = {
  id: "00000000-0000-0000-0000-000000000001",
  full_name: "Ana Pérez",
  email: "ana@example.com",
  phone: "+56911111111",
  role: "conductor",
  client_id: null,
  organization: null,
  active: true,
  password_chosen: true,
};
const CLIENTE = { ...ANA, id: "00000000-0000-0000-0000-00000000000a", role: "cliente" };
const TRUCK = { id: "00000000-0000-0000-0000-0000000000f1", plate: "AB-1234", kind: "camion" };
const TRAILER = {
  id: "00000000-0000-0000-0000-0000000000f2",
  plate: "CD5678",
  kind: "semirremolque",
};
const TRACTOR = { id: "00000000-0000-0000-0000-0000000000f3", plate: "EF9012", kind: "tracto" };
const RETIRED = { id: "00000000-0000-0000-0000-0000000000f4", plate: "ZZ0000", kind: "camion" };
const all = (v: typeof TRUCK, active = true) => ({ ...v, active });

function signedIn(role = "operaciones") {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: null, active: true },
    error: null,
    status: 200,
  });
  // list_users answers only for the account asked about.
  reads.users.mockImplementation((_name: string, args?: { p_user_id?: string }) => ({
    data: [CLIENTE, ANA].filter((user) => user.id === args?.p_user_id),
    error: null,
    status: 200,
  }));
  reads.held.mockResolvedValue({
    data: [{ vehicles: TRAILER }, { vehicles: TRUCK }],
    error: null,
    status: 200,
  });
  reads.vehicles.mockResolvedValue({
    data: [all(TRUCK), all(TRAILER), all(TRACTOR), all(RETIRED, false)],
    error: null,
    status: 200,
  });
}

const page = async (id = ANA.id) =>
  renderToStaticMarkup(await DriverPage({ params: Promise.resolve({ id }) }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("driver page", () => {
  it("shows the driver and the vehicles held, by plate", async () => {
    signedIn();

    const html = await page();

    expect(html).toContain("Ana Pérez");
    expect(html).toContain("+56911111111");
    expect(html).toContain("Activo");
    expect(html).toContain("Camión");
    expect(html).toContain("Semirremolque");
    expect(html.indexOf("AB-1234")).toBeLessThan(html.indexOf("CD5678"));
  });

  it("reads only the open assignments of this driver", async () => {
    signedIn();

    await page();

    expect(reads.heldFilter).toHaveBeenCalledWith(
      "driver_vehicle_assignments",
      "vehicles(id, plate, kind)",
    );
    expect(reads.heldFilter).toHaveBeenCalledWith("driver_id", ANA.id, "unassigned_at", null);
  });

  it("lets each held vehicle be removed", async () => {
    signedIn();

    const html = await page();

    expect(html.match(/>Quitar</g)).toHaveLength(2);
    expect(html).toContain(`value="${TRUCK.id}"`);
    expect(html).toContain(`value="${TRAILER.id}"`);
    // One hidden driver per removal form and one in the form that assigns.
    expect(html.split(`name="driverId" value="${ANA.id}"`)).toHaveLength(4);
  });

  it("reads the vehicle of an assignment whether it comes as an object or as a list", async () => {
    signedIn();
    reads.held.mockResolvedValue({
      data: [{ vehicles: [TRUCK] }],
      error: null,
      status: 200,
    });

    const html = await page();

    expect(html).toContain(`name="vehicleId" value="${TRUCK.id}"`);
    expect(html.match(/>Quitar</g)).toHaveLength(1);
  });

  it("offers to assign only active vehicles the driver does not hold", async () => {
    signedIn();

    const html = await page();

    const form = html.slice(html.indexOf("<select"), html.indexOf("</select>"));
    expect(form).toContain("EF9012");
    expect(form).not.toContain("AB-1234");
    expect(form).not.toContain("CD5678");
    expect(form).not.toContain("ZZ0000");
    expect(html).toContain("Asignar vehículo");
  });

  it("says so when the driver holds no vehicle", async () => {
    signedIn();
    reads.held.mockResolvedValue({ data: [], error: null, status: 200 });

    const html = await page();

    expect(html).toContain("Sin vehículo asignado");
    expect(html).not.toContain(">Quitar<");
  });

  it("says so when there is nothing left to assign", async () => {
    signedIn();
    reads.vehicles.mockResolvedValue({
      data: [all(TRUCK), all(TRAILER)],
      error: null,
      status: 200,
    });

    const html = await page();

    expect(html).toContain("No hay vehículos activos para asignar.");
    expect(html).not.toContain("<select");
  });

  it("links to the account and back to the list", async () => {
    signedIn();

    const html = await page();

    expect(html).toContain(`href="/ops/users/${ANA.id}"`);
    expect(html).toContain('href="/ops/drivers"');
  });

  it.each([
    ["an account that is not a driver", CLIENTE.id],
    ["an account that does not exist", "00000000-0000-0000-0000-0000000000ff"],
    ["an id that is not a UUID", "nadie"],
  ])("answers not found for %s", async (_label, id) => {
    signedIn();

    await expect(page(id)).rejects.toThrow("not-found");
  });

  it.each(["cliente", "conductor"])("sends a %s home without reading", async (role) => {
    signedIn(role);

    await expect(page()).rejects.toThrow(/redirect:/);
    expect(reads.users).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(page()).rejects.toThrow("redirect:/login");
  });

  it.each([
    ["accounts", () => reads.users],
    ["held vehicles", () => reads.held],
    ["vehicles", () => reads.vehicles],
  ])("reports unreadable %s as unavailable, not as empty", async (_label, read) => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    read().mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    const html = await page();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Sin vehículo asignado");
    expect(html).not.toContain("Asignar vehículo");
  });
});
