import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChangePasswordPage from "../app/auth/change-password/page";
import SetPasswordPage from "../app/auth/set-password/page";
import LoginPage from "../app/login/page";
import Home from "../app/page";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));
vi.mock("@/lib/auth/actions", () => ({
  signIn: vi.fn(),
  signOut: vi.fn(),
  setPassword: vi.fn(),
  changePassword: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const signedIn = () => {
  getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "ana@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Ana", role: "operaciones", client_id: null, active: true },
    error: null,
    status: 200,
  });
};
const signedOut = () => getUser.mockResolvedValue({ data: { user: null } });
const params = (values: Record<string, string>) => ({
  params: Promise.resolve({}),
  searchParams: Promise.resolve(values),
});
const render = async (page: Promise<ReactElement>) => renderToStaticMarkup(await page);

afterEach(() => vi.resetAllMocks());

describe("login page", () => {
  it.each([
    ["expired", "Tu sesión terminó. Vuelve a iniciar sesión."],
    [
      "signout",
      "Cerramos la sesión en este dispositivo, pero no pudimos confirmarlo con el servicio.",
    ],
  ])("explains the %s notice", async (error, message) => {
    expect(await render(LoginPage(params({ error })))).toContain(message);
  });

  it("shows the form without notices", async () => {
    const html = await render(LoginPage(params({})));

    expect(html).toContain('name="email"');
    expect(html).not.toContain('role="alert"');
  });

  it("asks for a new invitation after an invalid link", async () => {
    const html = await render(LoginPage(params({ error: "invite" })));

    expect(html).toContain("Pide una nueva invitación.");
  });

  it("asks to retry the link when the service failed", async () => {
    const html = await render(LoginPage(params({ error: "unavailable" })));

    expect(html).toContain("Vuelve a abrir el enlace");
    expect(html).toContain("Si el enlace aparece como no válido, pide ayuda a Operaciones.");
    expect(html).not.toContain("Pide una nueva invitación.");
  });

  it("ignores unknown notices", async () => {
    const html = await render(LoginPage(params({ error: "toString" })));

    expect(html).not.toContain('role="alert"');
  });
});

const withoutRole = () => {
  signedIn();
  maybeSingle.mockResolvedValue({ data: null, error: null, status: 200 });
};

describe("home page", () => {
  it.each([
    ["operaciones", "/ops"],
    ["cliente", "/cliente"],
    ["conductor", "/conductor"],
  ])("sends %s to its area", async (role, path) => {
    signedIn();
    maybeSingle.mockResolvedValue({
      data: { full_name: "Ana", role, client_id: null, active: true },
      error: null,
      status: 200,
    });

    await expect(Home(params({}))).rejects.toThrow(new RegExp(`^redirect:${path}$`));
  });

  it.each<[Record<string, string>, string]>([
    [{ notice: "password" }, "/ops?notice=password"],
    [{ error: "signout" }, "/ops?error=signout"],
    [{ error: "other", notice: "other", next: "https://example.org" }, "/ops"],
  ])("carries only the known notices along (%j)", async (values, target) => {
    signedIn();

    await expect(Home(params(values))).rejects.toMatchObject({ message: `redirect:${target}` });
  });

  it("offers to log in without a session", async () => {
    signedOut();

    const html = await render(Home(params({})));

    expect(html).toContain('href="/login"');
    expect(html).not.toContain("Cerrar sesión");
  });

  it("shows the session and offers to close it", async () => {
    withoutRole();

    const html = await render(Home(params({})));

    expect(html).toContain("ana@example.com");
    expect(html).toContain("Cerrar sesión");
  });

  it("says when closing the session failed", async () => {
    withoutRole();

    const html = await render(Home(params({ error: "signout" })));

    expect(html).toContain("No pudimos cerrar la sesión. Intenta de nuevo.");
  });
});

describe("home page during an outage", () => {
  const outage = () =>
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    });

  it("does not present a signed-in person as signed out", async () => {
    outage();

    const html = await render(Home(params({})));

    expect(html).toContain("No pudimos conectar con el servicio.");
    expect(html).toContain("Cerrar sesión");
    expect(html).not.toContain('href="/login"');
  });

  it("keeps the retry within reach after a failed sign-out", async () => {
    outage();

    const html = await render(Home(params({ error: "signout" })));

    expect(html).toContain("No pudimos cerrar la sesión. Intenta de nuevo.");
    expect(html).toContain("<form");
  });
});

describe("home page for a signed-in person", () => {
  afterEach(() => vi.restoreAllMocks());

  const row = { full_name: "Ana Pérez", role: "cliente", client_id: "client-1", active: true };
  const home = async (result: object) => {
    getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "ana@example.com" } } });
    maybeSingle.mockResolvedValue(result);
    return render(Home(params({})));
  };

  it.each([
    [{ data: null, error: null, status: 200 }, "Tu cuenta aún no tiene un rol asignado."],
    [{ data: { ...row, active: false }, error: null, status: 200 }, "Tu cuenta está desactivada."],
    [{ data: null, error: { code: "PGRST000" }, status: 503 }, "No pudimos leer tu perfil."],
  ])("explains why there is no role (%#)", async (result, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const html = await home(result);

    expect(html).toContain(message);
    expect(html).toContain("Cerrar sesión");
    expect(html).not.toContain("Ana Pérez");
  });
});

describe("set password page", () => {
  it("sends visitors without a session to the login page", async () => {
    signedOut();

    await expect(SetPasswordPage()).rejects.toThrow("redirect:/login");
  });

  it("shows the form to the invited person", async () => {
    signedIn();

    const html = await render(SetPasswordPage());

    expect(html).toContain("ana@example.com");
    expect(html).toContain('name="confirmation"');
  });
});

const unreachable = () =>
  getUser.mockResolvedValue({
    data: { user: null },
    error: { name: "AuthRetryableFetchError", status: 503 },
  });

describe.each([
  ["set password", SetPasswordPage],
  ["change password", ChangePasswordPage],
])("%s page during an outage", (_name, page) => {
  it("asks to reload instead of sending the person away", async () => {
    unreachable();

    const html = await render(page());

    expect(html).toContain("Vuelve a cargar esta página");
    expect(html).not.toContain("<form");
  });
});

describe("change password page", () => {
  it("sends visitors without a session to the login page", async () => {
    signedOut();

    await expect(ChangePasswordPage()).rejects.toThrow("redirect:/login");
  });

  it("asks for the current password", async () => {
    signedIn();

    const html = await render(ChangePasswordPage());

    expect(html).toContain('name="current"');
    expect(html).toContain('name="confirmation"');
  });
});

describe("password change from the home page", () => {
  it("links to the screen when signed in without a role", async () => {
    withoutRole();

    expect(await render(Home(params({})))).toContain('href="/auth/change-password"');
  });

  it("confirms the change", async () => {
    withoutRole();

    const html = await render(Home(params({ notice: "password" })));

    expect(html).toContain("Tu contraseña se actualizó.");
  });
});
