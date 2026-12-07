import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClientLayout from "../app/cliente/layout";
import ClientHome from "../app/cliente/page";
import DriverLayout from "../app/conductor/layout";
import DriverHome from "../app/conductor/page";
import OpsLayout from "../app/ops/layout";
import OpsHome from "../app/ops/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));
vi.mock("@/lib/auth/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/users/onboard", () => ({ onboardUser: vi.fn() }));
vi.mock("@/lib/users/profile", () => ({ updateProfile: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

type Role = "operaciones" | "cliente" | "conductor";

function signedIn(role: Role) {
  getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "ana@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Ana Pérez", role, client_id: null, active: true },
    error: null,
    status: 200,
  });
}
const signedOut = () => getUser.mockResolvedValue({ data: { user: null } });
const unreachable = () =>
  getUser.mockResolvedValue({
    data: { user: null },
    error: { name: "AuthRetryableFetchError", status: 503 },
  });
const props = (values: Record<string, string> = {}) => ({
  params: Promise.resolve({}),
  searchParams: Promise.resolve(values),
});
const render = async (element: Promise<ReactElement>) => renderToStaticMarkup(await element);
const links = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

const areas = [
  {
    role: "operaciones" as const,
    label: "Operaciones",
    layout: OpsLayout,
    home: OpsHome,
    destinations: [
      "/ops",
      "/ops/requests",
      "/ops/requests/new",
      "/ops/trips",
      "/ops/users",
      "/ops/users/new",
      "/ops/clients",
      "/ops/drivers",
      "/ops/vehicles",
      "/ops/profile",
      "/auth/change-password",
    ],
  },
  {
    role: "cliente" as const,
    label: "Cliente",
    layout: ClientLayout,
    home: ClientHome,
    destinations: [
      "/cliente",
      "/cliente/requests",
      "/cliente/requests/new",
      "/cliente/profile",
      "/auth/change-password",
    ],
  },
  {
    role: "conductor" as const,
    label: "Conductor",
    layout: DriverLayout,
    home: DriverHome,
    destinations: ["/conductor", "/conductor/profile", "/auth/change-password"],
  },
];

describe.each(areas)("$role area", ({ role, label, layout, home, destinations }) => {
  const shell = () => render(layout({ children: <p>contenido</p>, params: Promise.resolve({}) }));

  it("offers only its own destinations and signing out", async () => {
    signedIn(role);

    const html = await shell();

    expect(links(html)).toEqual(destinations);
    expect(html).toContain(label);
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("contenido");
  });

  it("shows the person's name, role and email at home", async () => {
    signedIn(role);

    const html = await render(home(props()));

    expect(html).toContain("Ana Pérez");
    expect(html).toContain(label);
    expect(html).toContain("ana@example.com");
    expect(html).not.toContain('role="alert"');
  });

  it("shows pending notices at home", async () => {
    signedIn(role);

    expect(await render(home(props({ notice: "password" })))).toContain(
      "Tu contraseña se actualizó.",
    );
    expect(await render(home(props({ error: "signout" })))).toContain(
      "No pudimos cerrar la sesión. Intenta de nuevo.",
    );
  });

  it("hides navigation and content during an outage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    unreachable();

    const html = await shell();

    expect(html).toContain("Vuelve a cargar esta página");
    expect(html).not.toContain("contenido");
    expect(links(html)).toEqual([]);
  });

  it("sends a visitor without a session to login", async () => {
    signedOut();

    await expect(shell()).rejects.toThrow("redirect:/login");
  });
});

// A layout does not run again on client navigation, so every page has to guard itself. This
// finds pages on disk, so a new one cannot be added without a guard.
const appDir = fileURLToPath(new URL("../app", import.meta.url));
const files = areas.flatMap(({ role }) => {
  const area = role === "operaciones" ? "ops" : role;
  return readdirSync(`${appDir}/${area}`, { recursive: true, encoding: "utf8" }).map((file) => ({
    file: `${area}/${file}`,
    role,
  }));
});
const pages = files.filter(({ file }) => /\/page\.(tsx|ts|jsx|js)$/.test(file));

describe("every page of a role area", () => {
  const open = async (file: string) => {
    const page = await import(/* @vite-ignore */ `${appDir}/${file}`);
    return page.default(props());
  };

  it("is found", () => {
    expect(pages.map(({ file }) => file)).toContain("ops/users/new/page.tsx");
    expect(pages.length).toBeGreaterThanOrEqual(4);
  });

  // A route handler is not covered by the page checks below, so adding one has to extend them.
  it("includes no unchecked route handler", () => {
    expect(files.filter(({ file }) => /\/route\.(tsx|ts|jsx|js)$/.test(file))).toEqual([]);
  });

  it.each(pages)("$file sends a visitor without a session to login", async ({ file }) => {
    signedOut();

    await expect(open(file)).rejects.toThrow("redirect:/login");
  });

  it.each(pages)("$file turns other roles away", async ({ file, role }) => {
    for (const other of areas.filter((area) => area.role !== role)) {
      signedIn(other.role);

      await expect(open(file)).rejects.toThrow(/^redirect:\/$/);
    }
  });
});
