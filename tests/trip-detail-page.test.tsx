import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import OpsTripPage from "../app/ops/trips/[id]/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({
  trip: vi.fn(),
  events: vi.fn(),
  evidence: vi.fn(),
  sign: vi.fn(),
  calls: [] as unknown[][],
}));

// profiles are read by the guard; the trip, its events and its evidence answer from the queued
// results and record how they were asked; the bucket answers the signing of the paths it is given.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[], seconds: number) => {
          reads.calls.push(["sign", paths, seconds]);
          return reads.sign();
        },
      }),
    },
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle }) }) };
      }
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order", "limit"]) {
        builder[method] = (...args: unknown[]) => {
          reads.calls.push([table, method, ...args]);
          return builder;
        };
      }
      builder.maybeSingle = async () => reads.trip();
      builder.then = (resolve: (value: unknown) => unknown) =>
        resolve(table === "trip_events" ? reads.events() : reads.evidence());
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

const TRIP_ID = "7c1d1c2e-1f3a-4d57-9a53-0c6f2f3a8d22";
const REQUEST_ID = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const TRIP = {
  id: TRIP_ID,
  code: "V-0001",
  status: "aceptado",
  created_at: "2026-12-07T10:00:00+00:00",
  driver: { profile: { full_name: "Ana Pérez" } },
  vehicle: { plate: "ABCD12" },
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
const EVENTS = [
  {
    id: "e1",
    from_status: null,
    to_status: "pendiente",
    source: "system",
    reason: null,
    created_at: "2026-12-07T10:00:00+00:00",
    actor: null,
  },
  {
    id: "e2",
    from_status: "pendiente",
    to_status: "asignado",
    source: "web",
    reason: "Cliente prioritario",
    created_at: "2026-12-07T11:00:00+00:00",
    actor: { full_name: "Ops Person" },
  },
  {
    id: "e3",
    from_status: "asignado",
    to_status: "aceptado",
    source: "app",
    reason: null,
    created_at: "2026-12-07T12:15:00+00:00",
    actor: { full_name: "Ana Pérez" },
  },
];
const EVIDENCE = [
  {
    id: "v1",
    stage: "entrega",
    kind: "documento",
    storage_path: `${TRIP_ID}/entrega/guia.pdf`,
    signer_name: "Luis Soto",
    created_at: "2026-12-07T18:00:00+00:00",
  },
  {
    id: "v2",
    stage: "salida",
    kind: "foto",
    storage_path: `${TRIP_ID}/salida/frente.jpg`,
    signer_name: null,
    created_at: "2026-12-07T13:00:00+00:00",
  },
];

const ok = (data: unknown) => ({ data, error: null, status: 200 });
const failed = { data: null, error: { code: "XX000" }, status: 500 };

function signedIn(role: string) {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: role === "cliente" ? "c1" : null, active: true },
    error: null,
    status: 200,
  });
}

// An operations session with the trip, its events and its evidence answered, each overridable.
function prepare({
  trip = ok(TRIP),
  events = ok(EVENTS),
  evidence = ok(EVIDENCE),
  sign = {
    data: [
      {
        path: `${TRIP_ID}/entrega/guia.pdf`,
        signedUrl: "https://files.test/guia?t=1",
        error: null,
      },
      {
        path: `${TRIP_ID}/salida/frente.jpg`,
        signedUrl: "https://files.test/frente?t=2",
        error: null,
      },
    ],
    error: null,
  },
}: { trip?: unknown; events?: unknown; evidence?: unknown; sign?: unknown } = {}) {
  signedIn("operaciones");
  reads.trip.mockReturnValue(trip);
  reads.events.mockReturnValue(events);
  reads.evidence.mockReturnValue(evidence);
  reads.sign.mockReturnValue(sign);
}

const open = async (id = TRIP_ID) =>
  renderToStaticMarkup(await OpsTripPage({ params: Promise.resolve({ id }) }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  reads.calls.length = 0;
});

describe("trip detail: the trip", () => {
  it("shows the code, the state, the client, the route, the pickup, the driver and the vehicle", async () => {
    prepare();

    const html = await open();

    expect(html).toContain("V-0001");
    expect(html).toContain("Aceptado");
    expect(html).toContain("Constructora Alfa");
    expect(html).toContain("Bodega Sur → Ruta 5 km 20");
    expect(html).toContain("10-12-2026 09:30");
    expect(html).toContain("Ana Pérez");
    expect(html).toContain("ABCD12");
  });

  it("links back to the list and to the request of the trip", async () => {
    prepare();

    const html = await open();

    expect(html).toContain('href="/ops/trips"');
    expect(html).toContain(`href="/ops/requests/${REQUEST_ID}"`);
  });

  it("says a trip without driver or vehicle has none yet", async () => {
    prepare({ trip: ok({ ...TRIP, status: "pendiente", driver: null, vehicle: null }) });

    const html = await open();

    expect(html.match(/Sin asignar/g)).toHaveLength(2);
    expect(html).not.toContain("ABCD12");
  });

  it("is not found for a trip that does not exist or an id that is not one", async () => {
    prepare({ trip: ok(null) });

    await expect(open()).rejects.toThrow("not-found");
    await expect(open("no-es-un-id")).rejects.toThrow("not-found");
  });

  it("says the service is unavailable, not that the trip is missing, when the read fails", async () => {
    prepare({ trip: failed });

    expect(await open()).toContain("Servicio no disponible");
  });

  it("is only for operations", async () => {
    prepare();
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(open()).rejects.toThrow("redirect:/login");

    for (const role of ["cliente", "conductor"]) {
      signedIn(role);
      await expect(open()).rejects.toThrow("redirect:/");
    }
  });
});

describe("trip detail: the timeline", () => {
  it("lists the milestones from the oldest, each with its hour in Santiago", async () => {
    prepare();

    const html = await open();

    const first = html.indexOf("07-12-2026 07:00");
    const second = html.indexOf("07-12-2026 08:00");
    const third = html.indexOf("07-12-2026 09:15");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(third).toBeGreaterThan(second);
  });

  it("writes the change of state, who made it and the reason", async () => {
    prepare();

    const html = await open();

    expect(html).toContain("Pendiente → Asignado");
    expect(html).toContain("Asignado → Aceptado");
    expect(html).toContain("Ops Person");
    expect(html).toContain("Motivo: Cliente prioritario");
  });

  it("writes the birth of the trip and attributes an event without a person to the system", async () => {
    prepare();

    const html = await open();

    expect(html).toContain("Viaje creado · Pendiente");
    expect(html).toContain("Sistema");
  });

  it("asks only for the events of this trip, from the oldest", async () => {
    prepare();

    await open();

    expect(reads.calls).toContainEqual(["trip_events", "eq", "trip_id", TRIP_ID]);
    expect(reads.calls).toContainEqual(["trip_events", "order", "created_at", { ascending: true }]);
  });

  it("says when there are no events", async () => {
    prepare({ events: ok([]) });

    expect(await open()).toContain("Este viaje aún no tiene eventos.");
  });

  it("says the timeline could not be read and keeps the rest of the page", async () => {
    prepare({ events: failed });

    const html = await open();

    expect(html).toContain("No pudimos leer la cronología del viaje.");
    expect(html).not.toContain("Este viaje aún no tiene eventos.");
    expect(html).toContain("V-0001");
    expect(html).toContain("Foto");
  });

  it("tells that only the oldest are shown when the limit is reached", async () => {
    prepare({
      events: ok(Array.from({ length: 200 }, (_, index) => ({ ...EVENTS[1], id: `e${index}` }))),
    });

    expect(await open()).toContain("Se muestran los 200 eventos más antiguos.");
  });
});

describe("trip detail: the evidence", () => {
  it("groups the files by stage in the order of a trip, each with its kind and hour", async () => {
    prepare();

    const html = await open();

    expect(html.indexOf("Salida")).toBeGreaterThan(-1);
    expect(html.indexOf("Entrega")).toBeGreaterThan(html.indexOf("Salida"));
    expect(html).toContain("Foto");
    expect(html).toContain("Documento");
    expect(html).toContain("07-12-2026 10:00");
    expect(html).toContain("07-12-2026 15:00");
  });

  it("opens each file with its temporary link in a new tab", async () => {
    prepare();

    const html = await open();

    expect(html).toMatch(/<a [^>]*href="https:\/\/files\.test\/frente\?t=2"[^>]*>/);
    expect(html).toMatch(/<a [^>]*href="https:\/\/files\.test\/guia\?t=1"[^>]*>/);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("names who signed the delivery document", async () => {
    prepare();

    expect(await open()).toContain("Firmó Luis Soto");
  });

  it("signs the paths of this trip for ten minutes and never prints a path", async () => {
    prepare();

    const html = await open();

    expect(reads.calls).toContainEqual(["evidence", "eq", "trip_id", TRIP_ID]);
    expect(reads.calls).toContainEqual([
      "sign",
      [`${TRIP_ID}/entrega/guia.pdf`, `${TRIP_ID}/salida/frente.jpg`],
      600,
    ]);
    expect(html).not.toContain("guia.pdf");
    expect(html).not.toContain("frente.jpg");
  });

  it("says a file that could not be signed is not available and keeps the others", async () => {
    prepare({
      sign: {
        data: [
          { path: `${TRIP_ID}/entrega/guia.pdf`, signedUrl: "", error: "Object not found" },
          {
            path: `${TRIP_ID}/salida/frente.jpg`,
            signedUrl: "https://files.test/frente?t=2",
            error: null,
          },
        ],
        error: null,
      },
    });

    const html = await open();

    expect(html).toContain("no disponible");
    expect(html).toContain("https://files.test/frente?t=2");
  });

  it("says when there is no evidence, and does not sign anything", async () => {
    prepare({ evidence: ok([]) });

    const html = await open();

    expect(html).toContain("Este viaje aún no tiene evidencia.");
    expect(reads.calls.some(([name]) => name === "sign")).toBe(false);
  });

  it("says the evidence could not be read and keeps the rest of the page", async () => {
    prepare({ evidence: failed });

    const html = await open();

    expect(html).toContain("No pudimos leer la evidencia del viaje.");
    expect(html).not.toContain("Este viaje aún no tiene evidencia.");
    expect(html).toContain("Viaje creado · Pendiente");
  });

  it("shows a stage this version does not know after the known ones", async () => {
    prepare({
      evidence: ok([
        { ...EVIDENCE[1], id: "v3", stage: "devolucion", storage_path: `${TRIP_ID}/x/y.jpg` },
        EVIDENCE[1],
      ]),
      sign: { data: [], error: null },
    });

    const html = await open();

    expect(html.indexOf("devolucion")).toBeGreaterThan(html.indexOf("Salida"));
  });

  it("tells that only the oldest are shown when the limit is reached", async () => {
    prepare({
      evidence: ok(
        Array.from({ length: 200 }, (_, index) => ({ ...EVIDENCE[1], id: `v${index}` })),
      ),
      sign: { data: [], error: null },
    });

    expect(await open()).toContain("Se muestran los 200 archivos más antiguos.");
  });
});
