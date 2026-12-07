import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import DriversPage from "../app/ops/drivers/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({ users: vi.fn(), assignments: vi.fn(), open: vi.fn() }));

// profiles read by the guard; list_users and the open assignments answer from the queued results.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    rpc: reads.users,
    from: (table: string) => ({
      select: (columns: string) => {
        if (table === "profiles") return { eq: () => ({ maybeSingle }) };
        reads.assignments(table, columns);
        return { is: (column: string, value: unknown) => reads.open(column, value) };
      },
    }),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

function user(overrides: Record<string, unknown>) {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    full_name: "Ana Pérez",
    email: "ana@example.com",
    phone: "+56911111111",
    role: "conductor",
    client_id: null,
    organization: null,
    active: true,
    password_chosen: true,
    ...overrides,
  };
}

const ANA = user({});
const BRUNO = user({
  id: "00000000-0000-0000-0000-000000000002",
  full_name: "Bruno Díaz",
  phone: "+56922222222",
  password_chosen: false,
});
const CARLA = user({
  id: "00000000-0000-0000-0000-000000000003",
  full_name: "Carla Soto",
  phone: "+56933333333",
  active: false,
});
const OPS = user({
  id: "00000000-0000-0000-0000-000000000009",
  full_name: "Zoe Ops",
  role: "operaciones",
});
const CLIENTE = user({
  id: "00000000-0000-0000-0000-00000000000a",
  full_name: "Cami Cliente",
  role: "cliente",
});

function signedIn(role = "operaciones") {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: null, active: true },
    error: null,
    status: 200,
  });
  reads.users.mockResolvedValue({
    data: [CLIENTE, CARLA, OPS, BRUNO, ANA],
    error: null,
    status: 200,
  });
  reads.open.mockResolvedValue({
    data: [
      { driver_id: ANA.id, vehicles: { plate: "AB-1234" } },
      { driver_id: ANA.id, vehicles: { plate: "CD5678" } },
    ],
    error: null,
    status: 200,
  });
}

const page = async () => renderToStaticMarkup(await DriversPage());

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("drivers page", () => {
  it("lists only drivers, by name, with phone and account state", async () => {
    signedIn();

    const html = await page();

    expect(html).toContain("Ana Pérez");
    expect(html).toContain("+56911111111");
    expect(html).toContain("Bruno Díaz");
    expect(html).toContain("Carla Soto");
    expect(html).not.toContain("Zoe Ops");
    expect(html).not.toContain("Cami Cliente");
    expect(html.indexOf("Ana Pérez")).toBeLessThan(html.indexOf("Bruno Díaz"));
    expect(html.indexOf("Bruno Díaz")).toBeLessThan(html.indexOf("Carla Soto"));
    expect(html).toContain("Activo");
    expect(html).toContain("Invitado");
    expect(html).toContain("Desactivado");
  });

  it("links each driver to its page and offers a new driver with the role chosen", async () => {
    signedIn();

    const html = await page();

    expect(html).toContain(`href="/ops/drivers/${ANA.id}"`);
    expect(html).toContain(`href="/ops/drivers/${CARLA.id}"`);
    expect(html).toContain('href="/ops/users/new?role=conductor"');
    expect(html).toContain("Nuevo conductor");
  });

  it("shows the plates a driver holds and says so when there are none", async () => {
    signedIn();

    const html = await page();

    expect(html).toContain("AB-1234");
    expect(html).toContain("CD5678");
    expect(html.match(/Sin vehículo/g)).toHaveLength(2);
  });

  it("lists the plates of a driver in order, however they come", async () => {
    signedIn();
    reads.open.mockResolvedValue({
      data: [
        { driver_id: ANA.id, vehicles: { plate: "CD5678" } },
        { driver_id: ANA.id, vehicles: { plate: "AB-1234" } },
      ],
      error: null,
      status: 200,
    });

    expect(await page()).toContain("AB-1234, CD5678");
  });

  it("reads the vehicle of an assignment whether it comes as an object or as a list", async () => {
    signedIn();
    reads.open.mockResolvedValue({
      data: [{ driver_id: ANA.id, vehicles: [{ plate: "EF9012" }] }],
      error: null,
      status: 200,
    });

    expect(await page()).toContain("EF9012");
  });

  it("asks only for open assignments", async () => {
    signedIn();

    await page();

    expect(reads.assignments).toHaveBeenCalledWith(
      "driver_vehicle_assignments",
      "driver_id, vehicles(plate)",
    );
    expect(reads.open).toHaveBeenCalledWith("unassigned_at", null);
  });

  it("says so when there are no drivers", async () => {
    signedIn();
    reads.users.mockResolvedValue({ data: [OPS, CLIENTE], error: null, status: 200 });

    const html = await page();

    expect(html).toContain("Aún no hay conductores.");
    expect(html).toContain("Nuevo conductor");
  });

  it.each(["cliente", "conductor"])("sends a %s home without reading drivers", async (role) => {
    signedIn(role);

    await expect(page()).rejects.toThrow(/redirect:/);
    expect(reads.users).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(page()).rejects.toThrow("redirect:/login");
  });

  it("reports unreadable accounts as unavailable, not as no drivers", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.users.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    const html = await page();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Aún no hay conductores.");
  });

  it("reports unreadable assignments as unavailable, not as drivers without a vehicle", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.open.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    const html = await page();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Sin vehículo");
  });
});
