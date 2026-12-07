import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientRequestPage from "../app/cliente/requests/new/page";
import OpsRequestPage from "../app/ops/requests/new/page";
import { RequestFields, fillKey, keyFor, nextRows, sitesOf } from "../components/request-form";
import { PHONE_HINT, PHONE_PATTERN } from "../lib/phone";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({ sites: vi.fn(), clients: vi.fn() }));

// profiles are read by the guard; sites and clients answer from the queued results.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => ({
      select: () =>
        table === "profiles"
          ? { eq: () => ({ maybeSingle }) }
          : { order: table === "sites" ? reads.sites : reads.clients },
    }),
  }),
}));
vi.mock("@/lib/requests/actions", () => ({ createRequest: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const CLIENT_A = {
  id: "00000000-0000-0000-0000-0000000034c1",
  name: "Constructora Alfa",
  rut: "1-9",
};
const CLIENT_B = { id: "00000000-0000-0000-0000-0000000034c2", name: "Minera Beta", rut: "2-7" };
const SITES = [
  {
    id: "00000000-0000-0000-0000-0000000034a1",
    client_id: CLIENT_A.id,
    name: "Obra Norte",
    address: "Calle 1",
  },
  {
    id: "00000000-0000-0000-0000-0000000034a2",
    client_id: CLIENT_A.id,
    name: "Bodega Sur",
    address: null,
  },
  {
    id: "00000000-0000-0000-0000-0000000034b1",
    client_id: CLIENT_B.id,
    name: "Mina Oeste",
    address: "Ruta 5",
  },
];

function signedIn(role: string) {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: {
      full_name: "Me",
      role,
      client_id: role === "cliente" ? CLIENT_A.id : null,
      active: true,
    },
    error: null,
    status: 200,
  });
  reads.sites.mockResolvedValue({
    data: role === "cliente" ? SITES.slice(0, 2) : SITES,
    error: null,
    status: 200,
  });
  reads.clients.mockResolvedValue({ data: [CLIENT_A, CLIENT_B], error: null, status: 200 });
}

const clientPage = async () => renderToStaticMarkup(await ClientRequestPage());
const opsPage = async () => renderToStaticMarkup(await OpsRequestPage());
const count = (html: string, text: string) => html.split(text).length - 1;

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("new request form for a client", () => {
  it("asks for every data of the request, with the sites of its organization", async () => {
    signedIn("cliente");

    const html = await clientPage();

    expect(html).toContain("Nueva solicitud");
    for (const name of [
      "originSite",
      "originAddress",
      "destinationSite",
      "destinationAddress",
      "pickupAt",
      "cargo",
      "originName",
      "originPhone",
      "destinationName",
      "destinationPhone",
      "avisoName1",
      "avisoPhone1",
    ]) {
      expect(html).toContain(`name="${name}"`);
    }
    // Each end offers the two saved sites and the way to write another address.
    expect(count(html, "Obra Norte")).toBe(2);
    expect(count(html, "Bodega Sur")).toBe(2);
    expect(count(html, "Escribir otra dirección")).toBe(2);
    expect(html).not.toContain("Mina Oeste");
    expect(html).toContain("Enviar solicitud");
  });

  it("does not ask which client: it files for its own organization", async () => {
    signedIn("cliente");

    const html = await clientPage();

    expect(html).not.toContain('name="clientId"');
    expect(reads.clients).not.toHaveBeenCalled();
  });

  it("carries a creation key and the rules of each field for the browser", async () => {
    signedIn("cliente");

    const html = await clientPage();

    // The key is made by the browser when the form is shown, never by the server: a page
    // from the cache could bring back a key that was already used.
    expect(field(html, "creationKey")).toContain('value=""');
    expect(html).toContain('type="datetime-local"');
    expect(html).toContain("<textarea");
    expect(html).toContain('maxLength="1000"');
    expect(html).toContain('maxLength="200"');
    expect(html).toContain('maxLength="120"');
    expect(html).toContain(`pattern="${PHONE_PATTERN}"`);
    expect(html).toContain(`title="${PHONE_HINT}"`);
    expect(html).toContain('inputMode="tel"');
  });

  it("requires the dates, the cargo, both responsible people and the first notice", async () => {
    signedIn("cliente");

    const html = await clientPage();
    const required = (name: string) => {
      const tag = new RegExp(`<(?:input|textarea)\\b[^>]*\\bname="${name}"[^>]*>`).exec(html);
      expect(tag, name).not.toBeNull();
      return /\brequired\b/.test(tag![0]);
    };

    for (const name of [
      "pickupAt",
      "cargo",
      "originName",
      "originPhone",
      "destinationName",
      "destinationPhone",
      "avisoName1",
      "avisoPhone1",
    ]) {
      expect(required(name), name).toBe(true);
    }
    // The addresses are optional while a saved site is chosen.
    expect(required("originAddress")).toBe(false);
    expect(required("destinationAddress")).toBe(false);
  });

  it("starts with one notice contact and lets the person add up to five", async () => {
    signedIn("cliente");

    const html = await clientPage();

    expect(html).toContain('name="avisoName1"');
    expect(html).not.toContain('name="avisoName2"');
    expect(html).toContain("Agregar otro aviso");
    expect(html).toContain("Quitar último aviso");
  });

  it("explains when the sites cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn("cliente");
    reads.sites.mockResolvedValue({ data: null, error: { code: "XX000" }, status: 500 });

    const html = await clientPage();

    expect(html).toContain("Servicio no disponible");
    expect(html).not.toContain("Enviar solicitud");
  });

  it("works for a client with no saved sites", async () => {
    signedIn("cliente");
    reads.sites.mockResolvedValue({ data: [], error: null, status: 200 });

    const html = await clientPage();

    expect(html).toContain("Escribir otra dirección");
    expect(html).toContain("Enviar solicitud");
  });
});

describe("new request form for operations", () => {
  it("asks first for the client, from all the clients", async () => {
    signedIn("operaciones");

    const html = await opsPage();

    expect(html).toContain('name="clientId"');
    expect(html).toContain("Constructora Alfa");
    expect(html).toContain("Minera Beta");
    expect(html).toContain("Elige un cliente");
    // The key is made by the browser when the form is shown, never by the server: a page
    // from the cache could bring back a key that was already used.
    expect(field(html, "creationKey")).toContain('value=""');
  });

  it("offers no site until a client is chosen", async () => {
    signedIn("operaciones");

    const html = await opsPage();

    expect(html).not.toContain("Obra Norte");
    expect(html).not.toContain("Mina Oeste");
    expect(html).toContain("Escribir otra dirección");
  });

  it("explains when the clients or the sites cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn("operaciones");
    reads.clients.mockResolvedValue({ data: null, error: { code: "XX000" }, status: 500 });
    expect(await opsPage()).toContain("Servicio no disponible");

    signedIn("operaciones");
    reads.sites.mockResolvedValue({ data: null, error: { code: "XX000" }, status: 500 });
    expect(await opsPage()).toContain("Servicio no disponible");
  });
});

describe("access", () => {
  it("sends a person without a session to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(clientPage()).rejects.toThrow("redirect:/login");
    await expect(opsPage()).rejects.toThrow("redirect:/login");
  });

  it.each([
    ["a driver", "conductor", "client"],
    ["a driver", "conductor", "ops"],
    ["operations", "operaciones", "client"],
    ["a client", "cliente", "ops"],
  ])("sends %s away from the %s form", async (_label, role, page) => {
    signedIn(role);

    await expect(page === "client" ? clientPage() : opsPage()).rejects.toThrow("redirect:/");
  });

  it("shows the notice and no form during an outage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    });

    for (const html of [await clientPage(), await opsPage()]) {
      expect(html).toContain("Servicio no disponible");
      expect(html).not.toContain("Enviar solicitud");
    }
  });
});

describe("sitesOf", () => {
  it("keeps the sites of the chosen client", () => {
    expect(sitesOf(SITES, CLIENT_A.id).map((site) => site.name)).toEqual([
      "Obra Norte",
      "Bodega Sur",
    ]);
    expect(sitesOf(SITES, CLIENT_B.id).map((site) => site.name)).toEqual(["Mina Oeste"]);
  });

  it("is empty when no client is chosen or the client has none", () => {
    expect(sitesOf(SITES, "")).toEqual([]);
    expect(sitesOf(SITES, "00000000-0000-0000-0000-000000000000")).toEqual([]);
  });

  it("keeps every site when there is no client to choose", () => {
    expect(sitesOf(SITES, undefined)).toEqual(SITES);
  });
});

const button = (html: string, label: string) =>
  new RegExp(`<button\\b([^>]*)>\\s*${label}`).exec(html)?.[1] ?? "";
// The attribute, not the classes: they carry "disabled:" variants.
const disabled = (attributes: string) => /\sdisabled(="")?(\s|$)/.test(attributes);
const field = (html: string, name: string) =>
  new RegExp(`<(?:input|textarea)\\b[^>]*\\bname="${name}"[^>]*>`).exec(html)?.[0];
const fields = (values: Record<string, string>, clients = false) =>
  renderToStaticMarkup(
    <RequestFields
      values={values}
      sites={SITES}
      clients={clients ? [CLIENT_A, CLIENT_B] : undefined}
    />,
  );

describe("notice rows", () => {
  it.each([
    [1, 1, 2],
    [4, 1, 5],
    [5, 1, 5],
    [5, -1, 4],
    [2, -1, 1],
    [1, -1, 1],
  ] as const)("goes from %i rows to %i with step %i", (current, step, expected) => {
    expect(nextRows(current, step)).toBe(expected);
  });

  it("shows one row, with the button to remove it disabled", () => {
    const html = fields({});

    expect(field(html, "avisoName2")).toBeUndefined();
    expect(disabled(button(html, "Quitar último aviso"))).toBe(true);
    expect(disabled(button(html, "Agregar otro aviso"))).toBe(false);
  });

  it("shows the rows that were typed, and only the first one is required", () => {
    const html = fields({ avisoName1: "Ana", avisoPhone1: "+56911110003", avisoName3: "Cata" });

    expect(field(html, "avisoName3")).toBeDefined();
    expect(field(html, "avisoName4")).toBeUndefined();
    expect(field(html, "avisoName1")).toMatch(/\brequired\b/);
    expect(field(html, "avisoName2")).not.toMatch(/\brequired\b/);
    expect(field(html, "avisoPhone3")).not.toMatch(/\brequired\b/);
    expect(disabled(button(html, "Quitar último aviso"))).toBe(false);
    expect(disabled(button(html, "Agregar otro aviso"))).toBe(false);
  });

  it("stops at five rows", () => {
    const html = fields({ avisoPhone5: "+56911110005" });

    expect(field(html, "avisoName5")).toBeDefined();
    expect(field(html, "avisoName6")).toBeUndefined();
    expect(disabled(button(html, "Agregar otro aviso"))).toBe(true);
  });
});

describe("what was typed", () => {
  const typed = {
    originSite: SITES[0].id,
    destinationSite: "",
    destinationAddress: "Av. Destino 123",
    pickupAt: "2030-12-10T09:30",
    cargo: "Cemento 20 sacos",
    originName: "Olga",
    originPhone: "9 1111 0001",
  };

  it("is shown again in every field", () => {
    const html = fields(typed);

    expect(html).toContain(">Cemento 20 sacos</textarea>");
    expect(field(html, "pickupAt")).toContain('value="2030-12-10T09:30"');
    expect(field(html, "destinationAddress")).toContain('value="Av. Destino 123"');
    expect(field(html, "originName")).toContain('value="Olga"');
    expect(field(html, "originPhone")).toContain('value="9 1111 0001"');
    expect(html).toMatch(new RegExp(`<option value="${SITES[0].id}" selected`));
  });

  it("keeps the client that operations chose and offers only its sites", () => {
    const html = fields({ clientId: CLIENT_B.id }, true);

    expect(html).toMatch(new RegExp(`<option value="${CLIENT_B.id}" selected`));
    expect(html).toContain("Mina Oeste");
    expect(html).not.toContain("Obra Norte");
  });
});

describe("keyFor", () => {
  it("takes the key of the request just filed", () => {
    expect(keyFor({ attempt: 2, key: "next", values: { creationKey: "typed" } })).toBe("next");
  });

  it("keeps the typed key after a refused attempt", () => {
    expect(keyFor({ attempt: 2, error: "x", values: { creationKey: "typed" } })).toBe("typed");
  });

  it("has no key before the first attempt", () => {
    expect(keyFor({ attempt: 0 })).toBe("");
  });
});

describe("fillKey", () => {
  const formOf = (input: { value: string } | null) => ({
    elements: { namedItem: (name: string) => (name === "creationKey" ? input : null) },
  });

  it("gives the first attempt a new key, different each time the form is shown", () => {
    const first = { value: "" };
    const second = { value: "" };

    fillKey(formOf(first));
    fillKey(formOf(second));

    expect(first.value).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(second.value).not.toBe(first.value);
  });

  it("keeps the key of an attempt that is repeated", () => {
    const input = { value: "already-made" };

    fillKey(formOf(input));

    expect(input.value).toBe("already-made");
  });

  it("does nothing when the form has no key field", () => {
    expect(() => fillKey(formOf(null))).not.toThrow();
  });
});
