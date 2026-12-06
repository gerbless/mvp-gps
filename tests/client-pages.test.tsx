import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientPage from "../app/ops/clients/[id]/page";
import SitePage from "../app/ops/clients/[id]/sites/[siteId]/page";
import ClientsPage from "../app/ops/clients/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({
  clients: vi.fn(),
  client: vi.fn(),
  sites: vi.fn(),
  site: vi.fn(),
}));

// profiles read by the guard; clients and sites answer from the queued results.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => ({
      select: () => {
        if (table === "profiles") return { eq: () => ({ maybeSingle }) };
        if (table === "clients") {
          return { order: reads.clients, eq: () => ({ maybeSingle: reads.client }) };
        }
        return {
          eq: () => ({
            order: reads.sites,
            eq: () => ({ maybeSingle: reads.site }),
          }),
        };
      },
    }),
  }),
}));
vi.mock("@/lib/clients/actions", () => ({
  createClientRecord: vi.fn(),
  updateClientRecord: vi.fn(),
  createSite: vi.fn(),
  updateSite: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const CLIENT = {
  id: "00000000-0000-0000-0000-0000000000c1",
  name: "Acme Build",
  rut: "76000000-0",
};
const SITE = {
  id: "00000000-0000-0000-0000-0000000000a1",
  client_id: CLIENT.id,
  name: "Patio Norte",
  address: "Calle 1",
  lat: -33.45,
  lng: -70.66,
};

function signedIn(role = "operaciones") {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: null, active: true },
    error: null,
    status: 200,
  });
  reads.clients.mockResolvedValue({ data: [CLIENT], error: null, status: 200 });
  reads.client.mockResolvedValue({ data: CLIENT, error: null, status: 200 });
  reads.sites.mockResolvedValue({ data: [SITE], error: null, status: 200 });
  reads.site.mockResolvedValue({ data: SITE, error: null, status: 200 });
}

const list = async () => renderToStaticMarkup(await ClientsPage());
const detail = async (id = CLIENT.id) =>
  renderToStaticMarkup(await ClientPage({ params: Promise.resolve({ id }) }));
const site = async (siteId = SITE.id) =>
  renderToStaticMarkup(await SitePage({ params: Promise.resolve({ id: CLIENT.id, siteId }) }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("clients list", () => {
  it("shows each client with its RUT in the usual format and a form to create one", async () => {
    signedIn();

    const html = await list();

    expect(html).toContain("Acme Build");
    expect(html).toContain("76.000.000-0");
    expect(html).toContain(`href="/ops/clients/${CLIENT.id}"`);
    expect(html).toContain('name="name"');
    expect(html).toMatch(/<input[^>]*name="rut"[^>]*required|<input[^>]*required[^>]*name="rut"/);
    expect(html).toContain("Crear cliente");
  });

  it("says so when there are no clients", async () => {
    signedIn();
    reads.clients.mockResolvedValue({ data: [], error: null, status: 200 });

    const html = await list();

    expect(html).toContain("Aún no hay clientes.");
    expect(html).toContain("Crear cliente");
  });

  it.each(["cliente", "conductor"])("sends a %s home without reading clients", async (role) => {
    signedIn(role);

    await expect(list()).rejects.toThrow(/redirect:/);
    expect(reads.clients).not.toHaveBeenCalled();
  });

  it("reports a failed read as unavailable, not as an empty list", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.clients.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    const html = await list();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Aún no hay clientes.");
  });
});

describe("client page", () => {
  it("shows the client form, its sites and a form for a new site", async () => {
    signedIn();

    const html = await detail();

    expect(html).toContain('value="Acme Build"');
    expect(html).toContain('value="76.000.000-0"');
    expect(html).toContain("Patio Norte");
    expect(html).toContain("-33.45, -70.66");
    expect(html).toContain(`href="/ops/clients/${CLIENT.id}/sites/${SITE.id}"`);
    expect(html).toContain("Crear sitio");
    expect(html).toContain(`name="clientId" value="${CLIENT.id}"`);
  });

  it("gives every input of the two forms its own id, and each label points to one", async () => {
    signedIn();

    const html = await detail();
    const ids = [...html.matchAll(/<input[^>]*\sid="([^"]+)"/g)].map((match) => match[1]);
    const labelled = [...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((match) => match[1]);

    expect(ids.length).toBeGreaterThanOrEqual(6);
    expect(new Set(ids).size).toBe(ids.length);
    expect(labelled.sort()).toEqual([...ids].sort());
  });

  it("says so when the client has no sites", async () => {
    signedIn();
    reads.sites.mockResolvedValue({ data: [], error: null, status: 200 });

    expect(await detail()).toContain("Este cliente aún no tiene sitios.");
  });

  it("shows a dash for a site without address or coordinates", async () => {
    signedIn();
    reads.sites.mockResolvedValue({
      data: [{ ...SITE, address: null, lat: null, lng: null }],
      error: null,
      status: 200,
    });

    const html = await detail();

    expect(html.match(/<td[^>]*>—<\/td>/g)).toHaveLength(2);
    expect(html).not.toContain(">null<");
  });

  it("is not found for an unknown client and for an id that is not an id", async () => {
    signedIn();
    reads.client.mockResolvedValue({ data: null, error: null, status: 200 });

    await expect(detail()).rejects.toThrow("not-found");
    await expect(detail("not-an-id")).rejects.toThrow("not-found");
  });

  it("reports an unreadable client or sites as unavailable", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.sites.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });
    expect(await detail()).toContain("Servicio no disponible");

    reads.client.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });
    expect(await detail()).toContain("Servicio no disponible");
  });

  it("sends another role home", async () => {
    signedIn("cliente");

    await expect(detail()).rejects.toThrow(/redirect:/);
    expect(reads.client).not.toHaveBeenCalled();
  });
});

describe("site page", () => {
  it("edits the site and offers no way to change its client", async () => {
    signedIn();

    const html = await site();

    expect(html).toContain('value="Patio Norte"');
    expect(html).toContain('value="-33.45"');
    expect(html).toContain(`name="id" value="${SITE.id}"`);
    expect(html).toContain(`name="clientId" value="${CLIENT.id}"`);
    expect(html).not.toContain("<select");
    expect(html).toContain(`href="/ops/clients/${CLIENT.id}"`);
  });

  it("is not found when the site is not under that client", async () => {
    signedIn();
    reads.site.mockResolvedValue({ data: null, error: null, status: 200 });

    await expect(site()).rejects.toThrow("not-found");
    await expect(site("not-an-id")).rejects.toThrow("not-found");
  });

  it("reports an unreadable site as unavailable", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    reads.site.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    expect(await site()).toContain("Servicio no disponible");
  });

  it("sends another role home", async () => {
    signedIn("conductor");

    await expect(site()).rejects.toThrow(/redirect:/);
  });
});
