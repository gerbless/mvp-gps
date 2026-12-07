import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientDetailPage from "../app/cliente/requests/[id]/page";
import OpsDetailPage from "../app/ops/requests/[id]/page";
import { RequestDecision } from "../components/request-decision";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const find = vi.hoisted(() => vi.fn());

// profiles are read by the guard; the request answers from the queued result.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) =>
      table === "profiles"
        ? { select: () => ({ eq: () => ({ maybeSingle }) }) }
        : { select: () => ({ eq: () => ({ maybeSingle: find }) }) },
  }),
}));
vi.mock("@/lib/requests/decide", () => ({ approveRequest: vi.fn(), rejectRequest: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const ID = "0b9b1a0e-6f2d-4d57-9a53-0c6f2f3a8d11";
const REQUEST = {
  id: ID,
  status: "enviada",
  pickup_at: "2026-12-10T12:30:00+00:00",
  cargo_description: "Cemento en sacos",
  origin_address: "Calle 1",
  destination_address: "Ruta 5 km 20",
  created_at: "2026-12-07T10:00:00+00:00",
  reject_reason: null,
  decided_at: null,
  decider: null,
  client: { name: "Constructora Alfa" },
  origin: null,
  destination: null,
  request_contacts: [],
  trips: [],
};
const DECIDED = {
  decided_at: "2026-12-08T15:45:00+00:00",
  decider: { full_name: "Olga Operaciones" },
};

function signedIn(role: string, request: unknown) {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: role === "cliente" ? "c1" : null, active: true },
    error: null,
    status: 200,
  });
  find.mockResolvedValue({ data: request, error: null, status: 200 });
}

const at = { params: Promise.resolve({ id: ID }) };
const opsDetail = async () => renderToStaticMarkup(await OpsDetailPage(at));
const clientDetail = async () => renderToStaticMarkup(await ClientDetailPage(at));
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((match) => match[1]);

afterEach(() => {
  vi.resetAllMocks();
});

describe("the controls to decide", () => {
  it("offers operations to approve and to reject a sent request", async () => {
    signedIn("operaciones", REQUEST);

    const html = await opsDetail();

    expect(buttons(html)).toEqual(["Aprobar", "Rechazar"]);
    expect(html.split(`name="requestId" value="${ID}"`).length - 1).toBe(2);
    expect(html).toContain("Motivo del rechazo");
  });

  it("asks for the reason in a field that is required and limited to five hundred characters", async () => {
    signedIn("operaciones", REQUEST);

    const html = await opsDetail();

    const area = html.match(/<textarea[^>]*>/)![0];
    expect(area).toContain('name="reason"');
    expect(area).toContain("required");
    expect(area).toContain('maxLength="500"');
    expect(html).toMatch(/<label[^>]*>Motivo del rechazo<\/label>/);
  });

  it.each(["aprobada", "rechazada", "en_ejecucion", "completada", "cancelada"])(
    "does not offer to decide a request that is %s",
    async (status) => {
      signedIn("operaciones", {
        ...REQUEST,
        status,
        reject_reason: status === "rechazada" ? "No" : null,
      });

      const html = await opsDetail();

      expect(buttons(html)).toEqual([]);
      expect(html).not.toContain("<textarea");
    },
  );

  it("never offers a client to decide", async () => {
    signedIn("cliente", REQUEST);

    const html = await clientDetail();

    expect(html).toContain("Enviada");
    expect(buttons(html)).toEqual([]);
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Aprobar");
  });

  it("starts with both buttons enabled", () => {
    const html = renderToStaticMarkup(
      <RequestDecision requestId={ID} approve={vi.fn()} reject={vi.fn()} />,
    );

    expect(buttons(html)).toEqual(["Aprobar", "Rechazar"]);
    expect(html).not.toMatch(/<button[^>]*\sdisabled(=|>|\s)/);
  });
});

describe("the decision on the screen", () => {
  it("shows the client when it was decided, and not who decided", async () => {
    signedIn("cliente", { ...REQUEST, status: "aprobada", ...DECIDED });

    const html = await clientDetail();

    expect(html).toContain(">Decidida<");
    expect(html).toContain("08-12-2026 12:45");
    expect(html).not.toContain("Olga Operaciones");
  });

  it("shows operations when and who", async () => {
    signedIn("operaciones", { ...REQUEST, status: "aprobada", ...DECIDED });

    const html = await opsDetail();

    expect(html).toContain("08-12-2026 12:45 · Olga Operaciones");
  });

  it("shows operations the date alone when the person is not known", async () => {
    signedIn("operaciones", { ...REQUEST, status: "aprobada", ...DECIDED, decider: null });

    const html = await opsDetail();

    expect(html).toContain("08-12-2026 12:45");
    expect(html).not.toContain(" · ");
  });

  it("shows nothing about a decision for a request decided before it was recorded", async () => {
    signedIn("operaciones", { ...REQUEST, status: "aprobada" });
    const ops = await opsDetail();

    signedIn("cliente", { ...REQUEST, status: "aprobada" });
    const client = await clientDetail();

    expect(ops).not.toContain("Decidida");
    expect(client).not.toContain("Decidida");
  });

  it("shows the reason of a rejection next to the decision", async () => {
    signedIn("cliente", {
      ...REQUEST,
      status: "rechazada",
      reject_reason: "Sin camiones esa semana",
      ...DECIDED,
    });

    const html = await clientDetail();

    expect(html).toContain("Rechazada");
    expect(html).toContain("Sin camiones esa semana");
    expect(html).toContain("08-12-2026 12:45");
  });
});

describe("the trip of a request", () => {
  const TRIP = { id: "t1", code: "V-0001", status: "pendiente" };

  it("shows operations the code and state of the trip", async () => {
    signedIn("operaciones", { ...REQUEST, status: "aprobada", trips: [TRIP] });

    expect(await opsDetail()).toMatch(/<dt[^>]*>Viaje<\/dt><dd[^>]*>V-0001 · Pendiente<\/dd>/);
  });

  it("shows the client the code and state of its trip", async () => {
    signedIn("cliente", { ...REQUEST, status: "aprobada", trips: [TRIP] });

    expect(await clientDetail()).toMatch(/<dt[^>]*>Viaje<\/dt><dd[^>]*>V-0001 · Pendiente<\/dd>/);
  });

  it("lists the trips of a request with a comma between them", async () => {
    signedIn("operaciones", {
      ...REQUEST,
      status: "aprobada",
      trips: [TRIP, { id: "t2", code: "V-0002", status: "asignado" }],
    });

    expect(await opsDetail()).toContain("V-0001 · Pendiente, V-0002 · Asignado");
  });

  it("writes a state of the trip it does not know as it came", async () => {
    signedIn("operaciones", {
      ...REQUEST,
      status: "aprobada",
      trips: [{ ...TRIP, status: "en_revision" }],
    });

    expect(await opsDetail()).toContain("V-0001 · en_revision");
  });

  it("shows no trip line when the request has none", async () => {
    signedIn("operaciones", { ...REQUEST, status: "aprobada" });
    const ops = await opsDetail();

    signedIn("cliente", { ...REQUEST, status: "enviada" });
    const client = await clientDetail();

    expect(ops).not.toContain(">Viaje<");
    expect(client).not.toContain(">Viaje<");
  });

  it("shows no trip line for a request read without the trips", async () => {
    signedIn("operaciones", { ...REQUEST, status: "aprobada", trips: undefined });

    expect(await opsDetail()).not.toContain(">Viaje<");
  });
});
