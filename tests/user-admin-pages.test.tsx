import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import UserPage from "../app/ops/users/[id]/page";
import UsersPage from "../app/ops/users/page";
import { PHONE_HINT, PHONE_PATTERN } from "../lib/phone";

const getUser = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
const order = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    rpc,
    from: (table: string) => ({
      select: () => (table === "clients" ? { order } : { eq: () => ({ maybeSingle }) }),
    }),
  }),
}));
vi.mock("@/lib/users/admin", () => ({
  updateUser: vi.fn(),
  setUserActive: vi.fn(),
  resendAccess: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const IDS = {
  active: "00000000-0000-0000-0000-000000000001",
  invited: "00000000-0000-0000-0000-000000000002",
  disabled: "00000000-0000-0000-0000-000000000003",
  nobody: "00000000-0000-0000-0000-000000000009",
};

const row = (id: keyof typeof IDS, extra: object) => ({
  id: IDS[id],
  full_name: `Name ${id}`,
  email: `${id}@example.com`,
  phone: null,
  role: "operaciones",
  client_id: null,
  organization: null,
  active: true,
  password_chosen: true,
  ...extra,
});
const rows = [
  row("active", {}),
  row("invited", { role: "conductor", phone: "+56911111111", password_chosen: false }),
  row("disabled", { role: "cliente", client_id: "org-1", organization: "Acme", active: false }),
];

function signedIn(role = "operaciones") {
  getUser.mockResolvedValue({ data: { user: { id: "me", email: "me@example.com" } } });
  maybeSingle.mockResolvedValue({
    data: { full_name: "Me", role, client_id: null, active: true },
    error: null,
    status: 200,
  });
  rpc.mockImplementation(async (_name: string, args?: { p_user_id: string }) => ({
    data: rows.filter((user) => !args || user.id === args.p_user_id),
    error: null,
    status: 200,
  }));
  order.mockResolvedValue({ data: [{ id: "org-1", name: "Acme" }], error: null, status: 200 });
}

const list = async () => renderToStaticMarkup(await UsersPage());
const detail = async (id: string) =>
  renderToStaticMarkup(await UserPage({ params: Promise.resolve({ id }) }));

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("users list", () => {
  it("shows name, email, role, organization and state of each user", async () => {
    signedIn();

    const html = await list();

    expect(rpc).toHaveBeenCalledWith("list_users");
    for (const text of ["Name active", "invited@example.com", "Conductor", "Acme"]) {
      expect(html).toContain(text);
    }
    for (const state of ["Activo", "Invitado", "Desactivado"]) {
      expect(html).toContain(`>${state}<`);
    }
    expect(html).toContain(`href="/ops/users/${IDS.invited}"`);
    expect(html).toContain('href="/ops/users/new"');
  });

  it("sends another role home without reading users", async () => {
    signedIn("cliente");

    await expect(list()).rejects.toThrow("redirect:/");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reports a failed read as unavailable", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST000" }, status: 500 });

    expect(await list()).not.toContain("Name active");
  });
});

describe("user page", () => {
  it("offers resending only to an invited user", async () => {
    signedIn();

    const html = await detail(IDS.invited);

    expect(html).toContain("Reenviar invitación");
    expect(html).toContain("Desactivar cuenta");
    expect(html).toContain('value="+56911111111"');
    expect(html).not.toContain('name="organization"');
  });

  it("tells the browser the format of the phone", async () => {
    signedIn();

    const html = await detail(IDS.invited);

    expect(html).toContain(`pattern="${PHONE_PATTERN}"`);
    expect(html).toContain(`title="${PHONE_HINT}"`);
  });

  it("offers reactivation to a deactivated client and lets the organization change", async () => {
    signedIn();

    const html = await detail(IDS.disabled);

    expect(html).toContain("Reactivar cuenta");
    expect(html).not.toContain("Reenviar invitación");
    expect(html).toContain('name="organization"');
  });

  it("does not offer resending to an activated user nor edit email or role", async () => {
    signedIn();

    const html = await detail(IDS.active);

    expect(html).not.toContain("Reenviar invitación");
    expect(html).toContain("active@example.com");
    expect(html).not.toContain('name="email"');
    expect(html).not.toContain('name="role"');
  });

  it("answers not found for an unknown user", async () => {
    signedIn();

    await expect(detail(IDS.nobody)).rejects.toThrow("not-found");
  });

  it("reads only the user it shows", async () => {
    signedIn();

    await detail(IDS.invited);

    expect(rpc).toHaveBeenCalledExactlyOnceWith("list_users", { p_user_id: IDS.invited });
  });

  it("answers not found for something that is not an id", async () => {
    signedIn();

    await expect(detail("nobody")).rejects.toThrow("not-found");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends another role home", async () => {
    signedIn("conductor");

    await expect(detail(IDS.active)).rejects.toThrow("redirect:/");
    expect(rpc).not.toHaveBeenCalled();
  });
});
