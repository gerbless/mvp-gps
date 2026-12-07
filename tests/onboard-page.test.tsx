import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnboardFields } from "../app/ops/users/new/onboard-form";
import NewUserPage from "../app/ops/users/new/page";
import { PHONE_HINT, PHONE_PATTERN } from "../lib/phone";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const order = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => ({
      select: () => (table === "clients" ? { order } : { eq: () => ({ maybeSingle }) }),
    }),
  }),
}));
vi.mock("@/lib/users/onboard", () => ({ onboardUser: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const NO_ROLE_CHOSEN = /<option value="(cliente|conductor|operaciones)" selected/;
const organizations = [{ id: "org-1", name: "Acme Build" }];
const profile = (role: string, active = true) => ({
  data: { full_name: "Ana", role, client_id: null, active },
  error: null,
  status: 200,
});

function signedIn(result: object = profile("operaciones")) {
  getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "ana@example.com" } } });
  maybeSingle.mockResolvedValue(result);
  order.mockResolvedValue({ data: organizations, error: null, status: 200 });
}

const page = async (role?: string | string[]) =>
  renderToStaticMarkup(
    await NewUserPage(role === undefined ? undefined : { searchParams: Promise.resolve({ role }) }),
  );

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("new user page", () => {
  it("shows the form to operations", async () => {
    signedIn();

    const html = await page();

    for (const name of ["email", "fullName", "role"]) {
      expect(html).toContain(`name="${name}"`);
    }
  });

  it("starts without a role when the address names none", async () => {
    signedIn();

    const html = await page();

    expect(html).not.toMatch(NO_ROLE_CHOSEN);
    expect(html).not.toContain('name="phone"');
  });

  it.each([
    ["conductor", "Conductor", 'name="phone"'],
    ["cliente", "Cliente", 'name="organization"'],
    ["operaciones", "Operaciones", null],
  ])("preselects the role %s from the address", async (role, label, extra) => {
    signedIn();

    const html = await page(role);

    expect(html).toContain(`<option value="${role}" selected="">${label}</option>`);
    if (extra) expect(html).toContain(extra);
  });

  it.each(["admin", "", "Conductor", ["conductor", "cliente"], "conductor,cliente"])(
    "ignores the role %j from the address",
    async (role) => {
      signedIn();

      const html = await page(role);

      expect(html).not.toMatch(NO_ROLE_CHOSEN);
      expect(html).toContain('<option value="" selected="">Elige un rol</option>');
      expect(html).not.toContain('name="phone"');
    },
  );

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(page()).rejects.toThrow("redirect:/login");
  });

  it.each([
    profile("cliente"),
    profile("conductor"),
    profile("operaciones", false),
    { data: null, error: null, status: 200 },
  ])("sends anyone else home without the form (%j)", async (result) => {
    signedIn(result);

    await expect(page()).rejects.toThrow(/^redirect:\/$/);
    expect(order).not.toHaveBeenCalled();
  });

  it.each(["profile", "organizations"])("reports unreadable %s", async (source) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn();
    const failure = { data: null, error: { code: "PGRST000" }, status: 503 };
    (source === "profile" ? maybeSingle : order).mockResolvedValue(failure);

    const html = await page();

    expect(html).toContain('role="alert"');
    expect(html).not.toContain('name="email"');
  });
});

describe("onboarding fields", () => {
  const fields = (values: Record<string, string>) =>
    renderToStaticMarkup(<OnboardFields organizations={organizations} values={values} />);

  it("asks for nothing role specific before a role is chosen", () => {
    const html = fields({});

    expect(html).not.toContain('name="organization"');
    expect(html).not.toContain('name="phone"');
  });

  it("offers existing organizations or a new one to a client", () => {
    const html = fields({ role: "cliente" });

    expect(html).toContain('name="organization"');
    expect(html).toContain("Acme Build");
    expect(html).toContain("Crear una organización nueva");
    expect(html).not.toContain('name="clientName"');
    expect(html).not.toContain('name="phone"');
  });

  it("asks for the name and the RUT of a new organization", () => {
    const html = fields({ role: "cliente", organization: "new", clientName: "Nueva SA" });

    expect(html).toContain('name="clientName"');
    expect(html).toContain('name="clientRut"');
    expect(html).not.toContain("opcional");
    expect(html).toMatch(
      /<input[^>]*name="clientRut"[^>]*required|<input[^>]*required[^>]*name="clientRut"/,
    );
    expect(html).toContain('value="Nueva SA"');
  });

  it("asks a driver for the phone", () => {
    const html = fields({ role: "conductor", phone: "+56912345678" });

    expect(html).toContain('name="phone"');
    expect(html).toContain('value="+56912345678"');
    expect(html).not.toContain('name="organization"');
  });

  it("tells the browser the format of a driver's phone", () => {
    const html = fields({ role: "conductor" });

    expect(html).toContain(`pattern="${PHONE_PATTERN}"`);
    expect(html).toContain(`title="${PHONE_HINT}"`);
  });
});
