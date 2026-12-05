import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientProfile from "../app/cliente/profile/page";
import DriverProfile from "../app/conductor/profile/page";
import OpsProfile from "../app/ops/profile/page";

const getUser = vi.hoisted(() => vi.fn());
const tables = vi.hoisted(() => ({ session: vi.fn(), details: vi.fn(), drivers: vi.fn() }));

// The guard reads `role, active`; the profile view reads the person's details.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: () => ({
          maybeSingle:
            table === "drivers"
              ? tables.drivers
              : columns.includes("active")
                ? tables.session
                : tables.details,
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/users/profile", () => ({ updateProfile: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

type Role = "operaciones" | "cliente" | "conductor";
const ok = (data: unknown) => ({ data, error: null, status: 200 });
const failure = { data: null, error: { code: "PGRST000" }, status: 503 };

function signedIn(role: Role, details: object = {}) {
  getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "ana@example.com" } } });
  tables.session.mockResolvedValue(
    ok({ full_name: "Ana Pérez", role, client_id: null, active: true }),
  );
  tables.details.mockResolvedValue(
    ok({
      full_name: "Ana Pérez",
      phone: "+56912345678",
      phone_verified_at: null,
      clients: role === "cliente" ? { name: "Constructora Andes" } : null,
      ...details,
    }),
  );
  tables.drivers.mockResolvedValue(ok({ vehicles: { plate: "ABCD12", kind: "tracto" } }));
}
const props = { params: Promise.resolve({}), searchParams: Promise.resolve({}) };
const render = async (page: (p: typeof props) => Promise<ReactElement>) =>
  renderToStaticMarkup(await page(props));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("profile view", () => {
  it.each([
    ["operaciones", OpsProfile, "Operaciones"],
    ["cliente", ClientProfile, "Cliente"],
    ["conductor", DriverProfile, "Conductor"],
  ] as const)("shows a %s their own data in an editable form", async (role, page, label) => {
    signedIn(role);

    const html = await render(page);

    for (const shown of ["ana@example.com", label, "Sin verificar"]) {
      expect(text(html)).toContain(shown);
    }
    expect(html).toContain('value="Ana Pérez"');
    expect(html).toContain('value="+56912345678"');
    expect([...html.matchAll(/<input[^>]* name="([^"$]+)"/g)].map((m) => m[1])).toEqual([
      "fullName",
      "phone",
    ]);
  });

  it("says when the phone is verified", async () => {
    signedIn("operaciones", { phone_verified_at: "2026-12-05T10:00:00Z" });

    const shown = text(await render(OpsProfile));

    expect(shown).toContain("Verificado");
    expect(shown).not.toContain("Sin verificar");
  });

  it("says when there is no phone", async () => {
    signedIn("operaciones", { phone: null });

    const shown = text(await render(OpsProfile));

    expect(shown).toContain("Sin teléfono registrado");
    expect(shown).not.toContain("Sin verificar");
  });

  it("shows a client their organization and nobody else a vehicle", async () => {
    signedIn("cliente");

    const shown = text(await render(ClientProfile));

    expect(shown).toContain("Constructora Andes");
    expect(shown).not.toContain("Vehículo");
    expect(tables.drivers).not.toHaveBeenCalled();
  });

  it("shows a driver the assigned vehicle", async () => {
    signedIn("conductor");

    const shown = text(await render(DriverProfile));

    expect(shown).toContain("ABCD12");
    expect(shown).toContain("Tracto");
  });

  it.each([null, { vehicles: null }])("says when a driver has no vehicle (%j)", async (row) => {
    signedIn("conductor");
    tables.drivers.mockResolvedValue(ok(row));

    expect(text(await render(DriverProfile))).toContain("Sin vehículo asignado");
  });

  it.each([
    ["profile", "details"],
    ["vehicle", "drivers"],
  ] as const)("asks to reload when the %s cannot be read", async (_what, source) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn("conductor");
    tables[source].mockResolvedValue(failure);

    const html = await render(DriverProfile);

    expect(html).toContain("Vuelve a cargar esta página");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Sin vehículo");
  });
});
