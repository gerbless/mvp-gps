import { afterEach, describe, expect, it, vi } from "vitest";
import { onboardUser, type OnboardState } from "./onboard";

const getUser = vi.hoisted(() => vi.fn());
const invoke = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, functions: { invoke } }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const typed = {
  email: "ana@example.com",
  fullName: "Ana Pérez",
  role: "cliente",
  organization: "new",
  clientName: "Nueva SA",
  clientRut: "76.000.000-0",
  phone: "",
};
const previous: OnboardState = { attempt: 3 };

function form(values: Record<string, string> = typed) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "ops" } }, error: null });
const refusal = (status: number, body: object) => ({
  data: null,
  error: { name: "FunctionsHttpError", context: Response.json(body, { status }) },
});
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("onboardUser", () => {
  it("explains an account without a profile that cannot be replaced", async () => {
    signedIn();
    invoke.mockResolvedValue(refusal(409, { error: "account_without_profile" }));

    const state = await onboardUser(previous, form());

    expect(state.error).toBe(
      "La cuenta ya existe sin perfil y no se puede reemplazar. Pide ayuda al equipo técnico.",
    );
    expect(state.values).toEqual(typed);
  });

  it("sends a new organization to the function and confirms the invitation", async () => {
    signedIn();
    invoke.mockResolvedValue({ data: { ok: true }, error: null });

    await expect(onboardUser(previous, form())).resolves.toEqual({
      attempt: 4,
      sentTo: "ana@example.com",
    });
    expect(invoke).toHaveBeenCalledWith("onboard-user", {
      body: {
        email: "ana@example.com",
        fullName: "Ana Pérez",
        role: "cliente",
        phone: "",
        clientId: "",
        clientName: "Nueva SA",
        clientRut: "76.000.000-0",
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/ops/users/new");
  });

  it.each([
    ["9 1234 5678", "+56912345678"],
    ["56 9 1234 5678", "+56912345678"],
    ["+56912345678", "+56912345678"],
    ["", ""],
    ["llamar luego", "llamar luego"],
  ])("sends the phone %j as %j", async (phone, sent) => {
    signedIn();
    invoke.mockResolvedValue({ data: { ok: true }, error: null });

    await onboardUser(previous, form({ ...typed, role: "conductor", phone }));

    expect(invoke.mock.calls[0][1].body.phone).toBe(sent);
  });

  it("keeps the phone as it was typed when the function refuses it", async () => {
    signedIn();
    invoke.mockResolvedValue(refusal(422, { error: "invalid", field: "phone" }));

    const state = await onboardUser(previous, form({ ...typed, role: "conductor", phone: "9 12" }));

    expect(state.values).toMatchObject({ phone: "9 12" });
  });

  it("sends only the id of an existing organization", async () => {
    signedIn();
    invoke.mockResolvedValue({ data: { ok: true }, error: null });

    await onboardUser(previous, form({ ...typed, organization: "org-id" }));

    expect(invoke.mock.calls[0][1].body).toMatchObject({
      clientId: "org-id",
      clientName: "",
      clientRut: "",
    });
  });

  it.each([
    [422, { error: "invalid", field: "email" }, "Ingresa un email válido."],
    [422, { error: "invalid", field: "fullName" }, "Ingresa el nombre completo."],
    [422, { error: "invalid", field: "role" }, "Elige un rol."],
    [
      422,
      { error: "invalid", field: "organization" },
      "Elige una organización o escribe el nombre de la nueva.",
    ],
    [
      422,
      { error: "invalid", field: "clientRut" },
      "Ingresa un RUT válido, por ejemplo 76.123.456-7.",
    ],
    [
      422,
      { error: "invalid", field: "phone" },
      "Ingresa el teléfono en formato internacional, por ejemplo +56912345678.",
    ],
    [409, { error: "account_exists" }, "Ya existe una cuenta con ese email. No se modificó nada."],
    [
      409,
      { error: "organization_exists" },
      "Ya existe una organización con ese nombre. Elígela de la lista.",
    ],
    [
      422,
      { error: "organization_missing" },
      "La organización elegida ya no existe. Vuelve a cargar la página.",
    ],
    [403, { error: "forbidden" }, "No tienes permiso para dar de alta usuarios."],
    [401, { error: "unauthenticated" }, "Tu sesión ya no es válida. Vuelve a iniciar sesión."],
    [401, { message: "Invalid JWT" }, "Tu sesión ya no es válida. Vuelve a iniciar sesión."],
    [
      429,
      { error: "rate_limited" },
      "Se alcanzó el límite de correos. Intenta de nuevo más tarde.",
    ],
    [
      500,
      { error: "creation_failed" },
      "No se pudo completar el alta y no se creó nada. Intenta de nuevo.",
    ],
    [
      500,
      { error: "incomplete" },
      "El alta quedó incompleta y la cuenta puede estar sin perfil. Pide ayuda al equipo técnico.",
    ],
  ])("explains a %i answer (%j) and keeps what was typed", async (status, body, message) => {
    signedIn();
    invoke.mockResolvedValue(refusal(status, body));

    await expect(onboardUser(previous, form())).resolves.toEqual({
      attempt: 4,
      error: message,
      values: typed,
    });
  });

  it.each([
    refusal(503, { error: "unavailable" }),
    refusal(404, { code: "NOT_FOUND" }),
    { data: null, error: { name: "FunctionsFetchError", context: new TypeError("fetch failed") } },
  ])("reports a service failure and logs it without personal data", async (result) => {
    signedIn();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    invoke.mockResolvedValue(result);

    await expect(onboardUser(previous, form())).resolves.toMatchObject({ error: SERVICE });
    expect(JSON.stringify(log.mock.calls)).toContain("onboard-user");
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@example.com");
  });

  it("goes to login without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(onboardUser(previous, form())).rejects.toThrow("redirect:/login");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("does not read an outage as a closed session", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 0 },
    });

    await expect(onboardUser(previous, form())).resolves.toEqual({
      attempt: 4,
      error: SERVICE,
      values: typed,
    });
    expect(invoke).not.toHaveBeenCalled();
  });
});
