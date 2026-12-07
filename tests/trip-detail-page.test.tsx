import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import OpsTripPage from "../app/ops/trips/[id]/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({
  trip: vi.fn(),
  events: vi.fn(),
  evidence: vi.fn(),
  incidents: vi.fn(),
  exceptions: vi.fn(),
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
        resolve(
          {
            trip_events: reads.events,
            incidents: reads.incidents,
            trip_exceptions: reads.exceptions,
          }[table as "trip_events"]?.() ?? reads.evidence(),
        );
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

const INCIDENTS = [
  {
    id: "i1",
    type: "Retraso",
    description: "Taco en la ruta",
    created_at: "2026-12-07T11:30:00+00:00",
    author: { full_name: "Marta Díaz" },
  },
];
const EXCEPTIONS = [
  {
    id: "x1",
    rule: "entrega",
    reason: "Cliente sin firma disponible",
    created_at: "2026-12-07T11:45:00+00:00",
    author: { full_name: "Luis Soto" },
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
  incidents = ok([]),
  exceptions = ok([]),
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
}: {
  trip?: unknown;
  events?: unknown;
  evidence?: unknown;
  incidents?: unknown;
  exceptions?: unknown;
  sign?: unknown;
} = {}) {
  signedIn("operaciones");
  reads.trip.mockReturnValue(trip);
  reads.events.mockReturnValue(events);
  reads.evidence.mockReturnValue(evidence);
  reads.incidents.mockReturnValue(incidents);
  reads.exceptions.mockReturnValue(exceptions);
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

const KEY = /name="clientKey" value="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/;

describe("trip detail: incidents", () => {
  it("lists them with their type, description, author and hour", async () => {
    prepare({ incidents: ok(INCIDENTS) });

    const html = await open();

    expect(html).toContain("Incidencias");
    expect(html).toContain("Retraso");
    expect(html).toContain("Taco en la ruta");
    expect(html).toContain("Marta Díaz");
    expect(html).toContain("07-12-2026 08:30");
  });

  it("asks only for the incidents of this trip, from the oldest", async () => {
    prepare();

    await open();

    expect(reads.calls).toContainEqual(["incidents", "eq", "trip_id", TRIP_ID]);
    expect(reads.calls).toContainEqual(["incidents", "order", "created_at", { ascending: true }]);
  });

  it("says when there are none", async () => {
    prepare();

    expect(await open()).toContain("Este viaje aún no tiene incidencias.");
  });

  it("offers the form with the types, the trip and a key to retry without duplicating", async () => {
    prepare();

    const html = await open();

    expect(html).toContain(`name="tripId" value="${TRIP_ID}"`);
    expect(html).toMatch(KEY);
    for (const type of [
      "Daño en la carga",
      "Responsable ausente",
      "Documento faltante",
      "Retraso",
      "Otro",
    ]) {
      expect(html).toContain(`<option value="${type}">`);
    }
    expect(html).toContain("Registrar incidencia");
  });

  it("makes a new key on every render", async () => {
    prepare();
    const first = (await open()).match(KEY)?.[0];
    const second = (await open()).match(KEY)?.[0];

    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
  });

  it("says they could not be read, keeps the rest and the form", async () => {
    prepare({ incidents: failed });

    const html = await open();

    expect(html).toContain("No pudimos leer las incidencias del viaje.");
    expect(html).not.toContain("Este viaje aún no tiene incidencias.");
    expect(html).toContain("Registrar incidencia");
    expect(html).toContain("V-0001");
  });

  it("tells that only the oldest are shown when the limit is reached", async () => {
    prepare({
      incidents: ok(
        Array.from({ length: 200 }, (_, index) => ({ ...INCIDENTS[0], id: `i${index}` })),
      ),
    });

    expect(await open()).toContain("Se muestran las 200 incidencias más antiguas.");
  });
});

describe("trip detail: exceptions", () => {
  it("lists them with their rule, reason, who authorized them and the hour", async () => {
    prepare({ exceptions: ok(EXCEPTIONS) });

    const html = await open();

    expect(html).toContain("Excepciones");
    expect(html).toContain("Cliente sin firma disponible");
    expect(html).toContain("Luis Soto");
    expect(html).toContain("07-12-2026 08:45");
  });

  it("asks only for the exceptions of this trip, from the oldest", async () => {
    prepare();

    await open();

    expect(reads.calls).toContainEqual(["trip_exceptions", "eq", "trip_id", TRIP_ID]);
    expect(reads.calls).toContainEqual([
      "trip_exceptions",
      "order",
      "created_at",
      { ascending: true },
    ]);
  });

  it("says when there are none, and the header says so too", async () => {
    prepare();

    const html = await open();

    expect(html).toContain("Este viaje aún no tiene excepciones.");
    expect(html).not.toContain("Excepción de entrega");
  });

  it("shows in the header which exceptions are in force", async () => {
    prepare({
      exceptions: ok([...EXCEPTIONS, { ...EXCEPTIONS[0], id: "x2", rule: "salida" }]),
    });

    const html = await open();
    const header = html.slice(0, html.indexOf("Cronología"));

    expect(header).toContain("Excepción de entrega");
    expect(header).toContain("Excepción de salida");
  });

  it("tells that only the oldest are shown when the limit is reached", async () => {
    prepare({
      exceptions: ok(
        Array.from({ length: 200 }, (_, index) => ({ ...EXCEPTIONS[0], id: `x${index}` })),
      ),
    });

    expect(await open()).toContain("Se muestran las 200 excepciones más antiguas.");
  });

  it("offers the form only with the rules not authorized yet", async () => {
    prepare({ exceptions: ok(EXCEPTIONS) });

    const html = await open();

    expect(html).toContain("Autorizar excepción");
    expect(html).toContain('<option value="salida">');
    expect(html).not.toContain('<option value="entrega">');
  });

  it("offers no form when both rules are authorized", async () => {
    prepare({
      exceptions: ok([...EXCEPTIONS, { ...EXCEPTIONS[0], id: "x2", rule: "salida" }]),
    });

    const html = await open();

    expect(html).not.toContain("Autorizar excepción");
    expect(html).toContain("Ya están autorizadas la salida y la entrega.");
  });

  it("says they could not be read and offers no form, so nothing is authorized twice by mistake", async () => {
    prepare({ exceptions: failed });

    const html = await open();

    expect(html).toContain("No pudimos leer las excepciones del viaje.");
    expect(html).not.toContain("Este viaje aún no tiene excepciones.");
    expect(html).not.toContain("Autorizar excepción");
    expect(html).toContain("V-0001");
  });
});

describe("trip detail: a finished trip", () => {
  it.each(["cerrado", "cancelado", "rechazado"])("a %s trip has no forms", async (status) => {
    prepare({
      trip: ok({ ...TRIP, status }),
      incidents: ok(INCIDENTS),
      exceptions: ok(EXCEPTIONS),
    });

    const html = await open();

    expect(html).not.toContain("Registrar incidencia");
    expect(html).not.toContain("Autorizar excepción");
    expect(html).toContain("Taco en la ruta");
    expect(html).toContain("Cliente sin firma disponible");
  });

  it("an open trip has both", async () => {
    prepare();

    const html = await open();

    expect(html).toContain("Registrar incidencia");
    expect(html).toContain("Autorizar excepción");
  });
});

describe("trip detail: the timeline with incidents and exceptions", () => {
  it("puts them between the milestones by hour", async () => {
    prepare({ incidents: ok(INCIDENTS), exceptions: ok(EXCEPTIONS) });

    const html = await open();
    const timeline = html.slice(html.indexOf("Cronología"), html.indexOf(">Incidencias<"));

    const assigned = timeline.indexOf("Pendiente → Asignado");
    const incident = timeline.indexOf("Incidencia · Retraso");
    const exception = timeline.indexOf("Excepción de entrega");
    const accepted = timeline.indexOf("Asignado → Aceptado");
    expect(assigned).toBeGreaterThan(-1);
    expect(incident).toBeGreaterThan(assigned);
    expect(exception).toBeGreaterThan(incident);
    expect(accepted).toBeGreaterThan(exception);
    expect(timeline).toContain("Motivo: Cliente sin firma disponible");
    expect(timeline).toContain("Taco en la ruta");
    expect(timeline).toContain("Marta Díaz");
    expect(timeline).toContain("Luis Soto");
  });

  it("says when the timeline lacks incidents or exceptions that could not be read", async () => {
    prepare({ incidents: failed, exceptions: failed });

    const html = await open();

    expect(html).toContain("La cronología no incluye las incidencias: no pudimos leerlas.");
    expect(html).toContain("La cronología no incluye las excepciones: no pudimos leerlas.");
    expect(html).toContain("Pendiente → Asignado");
  });

  it("keeps the incidents when the milestones could not be read", async () => {
    prepare({ events: failed, incidents: ok(INCIDENTS) });

    const html = await open();

    expect(html).toContain("No pudimos leer la cronología del viaje.");
    expect(html).toContain("Incidencia · Retraso");
  });

  it("says there is nothing yet only when everything was read and is empty", async () => {
    prepare({ events: ok([]) });

    expect(await open()).toContain("Este viaje aún no tiene eventos.");
  });
});
