import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientListPage from "../app/cliente/requests/page";
import ClientDetailPage from "../app/cliente/requests/[id]/page";
import OpsListPage from "../app/ops/requests/page";
import OpsDetailPage from "../app/ops/requests/[id]/page";
import { RequestStatusBadge } from "../components/request-status-badge";
import { cargoSummary, placeOf } from "../components/request-list";
import { groupContacts } from "../components/request-detail";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({ list: vi.fn(), find: vi.fn(), calls: [] as unknown[][] }));

// profiles are read by the guard; transport_requests answer from the queued results and record
// how they were asked.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle }) }) };
      }
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order", "limit"]) {
        builder[method] = (...args: unknown[]) => {
          reads.calls.push([method, ...args]);
          return builder;
        };
      }
      builder.maybeSingle = () => reads.find();
      builder.then = (resolve: (value: unknown) => unknown) => resolve(reads.list());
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

const ID = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const ROW = {
  id: ID,
  status: "enviada",
  pickup_at: "2026-12-10T12:30:00+00:00",
  cargo_description: "Cemento en sacos",
  origin_address: null,
  destination_address: "Ruta 5 km 20",
  created_at: "2026-12-07T10:00:00+00:00",
  client: { name: "Constructora Alfa" },
  origin: { name: "Bodega Sur", address: "Calle 1" },
  destination: null,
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
const found = (row: unknown) =>
  reads.find.mockResolvedValue({ data: row, error: null, status: 200 });
const query = (estado?: string | string[]) => ({ searchParams: Promise.resolve({ estado }) });
const at = (id: string) => ({ params: Promise.resolve({ id }) });

const clientList = async (estado?: string | string[]) =>
  renderToStaticMarkup(await ClientListPage(query(estado)));
const opsList = async (estado?: string | string[]) =>
  renderToStaticMarkup(await OpsListPage(query(estado)));
const clientDetail = async (id = ID) => renderToStaticMarkup(await ClientDetailPage(at(id)));
const opsDetail = async (id = ID) => renderToStaticMarkup(await OpsDetailPage(at(id)));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  reads.calls.length = 0;
});

describe("request list", () => {
  it("shows each request with its pickup in Santiago time, route, cargo and state", async () => {
    signedIn("cliente");
    listed([ROW]);

    const html = await clientList();

    expect(html).toContain("10-12-2026 09:30");
    expect(html).toContain("Bodega Sur → Ruta 5 km 20");
    expect(html).toContain("Cemento en sacos");
    expect(html).toContain("Enviada");
    expect(html).toContain(`href="/cliente/requests/${ID}"`);
    expect(html).toContain('href="/cliente/requests/new"');
  });

  it("writes the six states in Spanish", async () => {
    signedIn("cliente");
    listed(
      ["enviada", "aprobada", "rechazada", "en_ejecucion", "completada", "cancelada"].map(
        (status, index) => ({ ...ROW, id: `${ID.slice(0, -1)}${index}`, status }),
      ),
    );

    const html = await clientList();

    for (const label of [
      "Enviada",
      "Aprobada",
      "Rechazada",
      "En ejecución",
      "Completada",
      "Cancelada",
    ]) {
      // Once as a filter and once as the badge of its row.
      expect(html.split(`>${label}<`).length - 1).toBe(2);
    }
  });

  it("does not show the client column to a client, and shows it to operations", async () => {
    signedIn("cliente");
    listed([ROW]);
    const own = await clientList();

    signedIn("operaciones");
    listed([ROW]);
    const all = await opsList();

    expect(own).not.toContain("Constructora Alfa");
    expect(own).not.toContain(">Cliente<");
    expect(all).toContain(">Cliente<");
    expect(all).toContain("Constructora Alfa");
    expect(all).toContain(`href="/ops/requests/${ID}"`);
    expect(all).toContain('href="/ops/requests/new"');
  });

  it("asks for the newest first, up to one hundred, with no filter by default", async () => {
    signedIn("cliente");
    listed([]);

    await clientList();

    expect(reads.calls.map(([method]) => method)).toEqual(["select", "order", "limit"]);
    expect(reads.calls[1]).toEqual(["order", "created_at", { ascending: false }]);
    expect(reads.calls[2]).toEqual(["limit", 100]);
  });

  it("says so when there are no requests", async () => {
    signedIn("cliente");
    listed([]);

    const html = await clientList();

    expect(html).toContain("Aún no hay solicitudes.");
    expect(html).toContain('href="/cliente/requests/new"');
    expect(html).not.toContain("<table");
  });

  it("warns that it shows only the newest hundred", async () => {
    signedIn("operaciones");
    listed(
      Array.from({ length: 100 }, (_, index) => ({
        ...ROW,
        id: `${ID.slice(0, -3)}${index + 100}`,
      })),
    );
    const full = await opsList();

    listed(
      Array.from({ length: 99 }, (_, index) => ({
        ...ROW,
        id: `${ID.slice(0, -3)}${index + 100}`,
      })),
    );
    const short = await opsList();

    expect(full).toContain("Se muestran las 100 solicitudes más nuevas.");
    expect(short).not.toContain("Se muestran las");
  });

  it("shows the long cargo cut", async () => {
    signedIn("cliente");
    listed([{ ...ROW, cargo_description: "x".repeat(200) }]);

    const html = await clientList();

    expect(html).toContain(`${"x".repeat(80)}…`);
    expect(html).not.toContain("x".repeat(81));
  });

  it.each([
    ["a client", "cliente", clientList],
    ["operations", "operaciones", opsList],
  ])("shows the notice and no list to %s when the read fails", async (_label, role, open) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn(role);
    reads.list.mockReturnValue({ data: null, error: { code: "XX000" }, status: 500 });

    const html = await open();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Aún no hay solicitudes.");
  });
});

describe("request list filter", () => {
  it("offers all and each state, marking the current one", async () => {
    signedIn("operaciones");
    listed([ROW]);

    const html = await opsList("aprobada");

    expect(html).toContain('href="/ops/requests"');
    for (const state of [
      "enviada",
      "aprobada",
      "rechazada",
      "en_ejecucion",
      "completada",
      "cancelada",
    ]) {
      expect(html).toContain(`href="/ops/requests?estado=${state}"`);
    }
    expect(html.split('aria-current="page"').length - 1).toBe(1);
    expect(html).toMatch(/aria-current="page"[^>]*>Aprobada</);
  });

  it("marks all when there is no filter", async () => {
    signedIn("operaciones");
    listed([ROW]);

    expect(await opsList()).toMatch(/aria-current="page"[^>]*>Todas</);
  });

  it("asks the database for the state chosen", async () => {
    signedIn("cliente");
    listed([]);

    await clientList("aprobada");

    expect(reads.calls[1]).toEqual(["eq", "status", "aprobada"]);
  });

  it.each(["cualquiera", "", ["cualquiera", "aprobada"], undefined])(
    "shows everything for the value %j",
    async (value) => {
      signedIn("cliente");
      listed([ROW]);

      const html = await clientList(value);

      expect(reads.calls.some(([method]) => method === "eq")).toBe(false);
      expect(html).toMatch(/aria-current="page"[^>]*>Todas</);
    },
  );

  it("says there is none with that state", async () => {
    signedIn("cliente");
    listed([]);

    const html = await clientList("rechazada");

    expect(html).toContain("No hay solicitudes con ese estado.");
    expect(html).not.toContain("Aún no hay solicitudes.");
  });
});

describe("request detail", () => {
  const DETAIL = {
    ...ROW,
    reject_reason: null,
    request_contacts: [
      { role: "aviso", name: "Zoe", phone: "+56922222222" },
      { role: "responsable_destino", name: "Dani", phone: "+56933333333" },
      { role: "aviso", name: "Ana", phone: "+56911111111" },
      { role: "responsable_origen", name: "Orlando", phone: "+56944444444" },
    ],
  };

  it("shows the request, its state and its contacts grouped by role", async () => {
    signedIn("cliente");
    found(DETAIL);

    const html = await clientDetail();

    expect(html).toContain("Enviada");
    expect(html).toContain("Bodega Sur");
    expect(html).toContain("Ruta 5 km 20");
    expect(html).toContain("10-12-2026 09:30");
    expect(html).toContain("Cemento en sacos");
    expect(html).toContain("07-12-2026 07:00");
    expect(html).toContain('href="/cliente/requests"');
    expect(html).not.toContain("Constructora Alfa");
    expect(html.indexOf("Responsable en origen")).toBeLessThan(
      html.indexOf("Responsable en destino"),
    );
    expect(html.indexOf("Responsable en destino")).toBeLessThan(html.indexOf("Avisos"));
    expect(html).toContain("Orlando · +56944444444");
    expect(html).toContain("Dani · +56933333333");
    expect(html.indexOf("Ana · ")).toBeLessThan(html.indexOf("Zoe · "));
  });

  it("shows the client to operations", async () => {
    signedIn("operaciones");
    found(DETAIL);

    const html = await opsDetail();

    expect(html).toContain("Constructora Alfa");
    expect(html).toContain('href="/ops/requests"');
  });

  it("shows the reason of a rejected request, and no reason otherwise", async () => {
    signedIn("operaciones");
    found({ ...DETAIL, status: "rechazada", reject_reason: "Sin camiones esa semana" });
    const rejected = await opsDetail();

    found(DETAIL);
    const sent = await opsDetail();

    expect(rejected).toContain("Rechazada");
    expect(rejected).toContain("Motivo del rechazo:");
    expect(rejected).toContain("Sin camiones esa semana");
    expect(sent).not.toContain("Motivo del rechazo:");
  });

  it.each([
    ["a client", "cliente", clientDetail],
    ["operations", "operaciones", opsDetail],
  ])(
    "is not found for %s when it does not exist or is not visible, or the id is not valid",
    async (_label, role, open) => {
      signedIn(role);
      found(null);

      await expect(open()).rejects.toThrow("not-found");
      await expect(open("no-es-un-id")).rejects.toThrow("not-found");
    },
  );

  it.each([
    ["a client", "cliente", clientDetail],
    ["operations", "operaciones", opsDetail],
  ])("shows the notice to %s when the read fails", async (_label, role, open) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn(role);
    reads.find.mockResolvedValue({ data: null, error: { code: "XX000" }, status: 500 });

    const html = await open();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Volver a solicitudes");
  });
});

describe("state badge", () => {
  it("gives each known state its own tone", () => {
    const tones = [
      "enviada",
      "aprobada",
      "rechazada",
      "en_ejecucion",
      "completada",
      "cancelada",
    ].map((status) => renderToStaticMarkup(<RequestStatusBadge status={status} />));

    expect(new Set(tones.map((html) => html.match(/class="([^"]*)"/)![1])).size).toBe(6);
  });

  it("writes a state it does not know as it came, in a neutral tone", () => {
    const html = renderToStaticMarkup(<RequestStatusBadge status="archivada" />);

    expect(html).toContain(">archivada<");
    expect(html).toContain("bg-muted");
    expect(html).not.toContain("bg-blue-100");
  });
});

describe("access", () => {
  it("sends a person without a session to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(clientList()).rejects.toThrow("redirect:/login");
    await expect(opsList()).rejects.toThrow("redirect:/login");
    await expect(clientDetail()).rejects.toThrow("redirect:/login");
    await expect(opsDetail()).rejects.toThrow("redirect:/login");
  });

  it.each([
    ["a driver", "conductor", "client list"],
    ["a driver", "conductor", "ops list"],
    ["a driver", "conductor", "client detail"],
    ["a driver", "conductor", "ops detail"],
    ["operations", "operaciones", "client list"],
    ["operations", "operaciones", "client detail"],
    ["a client", "cliente", "ops list"],
    ["a client", "cliente", "ops detail"],
  ])("sends %s away from the %s", async (_label, role, screen) => {
    signedIn(role);
    listed([ROW]);
    found(ROW);
    const open = {
      "client list": () => clientList(),
      "ops list": () => opsList(),
      "client detail": () => clientDetail(),
      "ops detail": () => opsDetail(),
    }[screen]!;

    await expect(open()).rejects.toThrow("redirect:/");
    expect(reads.calls).toEqual([]);
  });
});

describe("helpers", () => {
  it("writes the site, else the typed address, else that the site is not available", () => {
    expect(placeOf({ name: "Bodega" }, "Calle 1")).toBe("Bodega");
    expect(placeOf(null, "Calle 1")).toBe("Calle 1");
    expect(placeOf(null, null)).toBe("Sitio no disponible");
  });

  it("cuts only the cargo that is longer than eighty characters", () => {
    expect(cargoSummary("a".repeat(80))).toBe("a".repeat(80));
    expect(cargoSummary("a".repeat(81))).toBe(`${"a".repeat(80)}…`);
    expect(cargoSummary(`${"a".repeat(78)} b`)).toBe(`${"a".repeat(78)} b`);
  });

  it("groups contacts by role and leaves out empty groups and unknown roles", () => {
    const groups = groupContacts([
      { role: "aviso", name: "Zoe", phone: "1" },
      { role: "aviso", name: "Ana", phone: "2" },
      { role: "otro", name: "Nadie", phone: "3" },
    ]);

    expect(groups).toEqual([
      {
        title: "Avisos",
        people: [
          { role: "aviso", name: "Ana", phone: "2" },
          { role: "aviso", name: "Zoe", phone: "1" },
        ],
      },
    ]);
    expect(groupContacts([])).toEqual([]);
  });
});
