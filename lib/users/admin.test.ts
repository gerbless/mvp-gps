import { afterEach, describe, expect, it, vi } from "vitest";
import { resendAccess, setUserActive, updateUser, type AdminState } from "./admin";

const getUser = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const invoke = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc, functions: { invoke } }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const previous: AdminState = { attempt: 1 };
const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "ops" } }, error: null });
const refusal = (status: number, body: object) => ({
  data: null,
  error: { name: "FunctionsHttpError", context: Response.json(body, { status }) },
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("updateUser", () => {
  const typed = { id: "user-id", fullName: "Ana", phone: "+56911111111", organization: "org-id" };

  it("saves through the database function", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: null, status: 204 });

    await expect(updateUser(previous, form(typed))).resolves.toEqual({
      attempt: 2,
      done: "Datos guardados.",
    });
    expect(rpc).toHaveBeenCalledWith("admin_update_user", {
      p_user_id: "user-id",
      p_full_name: "Ana",
      p_phone: "+56911111111",
      p_client_id: "org-id",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it.each([
    ["9 1234 5678", "+56912345678"],
    ["0056912345678", "+56912345678"],
    ["+54 11 2345 6789", "+541123456789"],
    ["", ""],
    ["llamar luego", "llamar luego"],
  ])("sends the phone %j as %j", async (phone, sent) => {
    signedIn();
    rpc.mockResolvedValue({ error: null, status: 204 });

    await updateUser(previous, form({ ...typed, phone }));

    expect(rpc.mock.calls[0][1].p_phone).toBe(sent);
  });

  it("keeps the phone as it was typed when the database refuses it", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: { code: "LT103" }, status: 400 });

    const state = await updateUser(previous, form({ ...typed, phone: "9 1234 567" }));

    expect(state.values).toMatchObject({ phone: "9 1234 567" });
  });

  it("sends no organization when the form has none", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: null, status: 204 });

    await updateUser(previous, form({ id: "user-id", fullName: "Ana", phone: "" }));

    expect(rpc.mock.calls[0][1].p_client_id).toBeNull();
  });

  it.each([
    ["LT101", "Ingresa el nombre (máximo 120 caracteres)."],
    ["LT102", "El teléfono es obligatorio para conductores."],
    ["LT103", "Ingresa el teléfono en formato internacional, por ejemplo +56912345678."],
    ["LT201", "Elige una organización existente."],
    ["LT202", "Ese usuario ya no existe. Vuelve a cargar la lista."],
    ["42501", "No tienes permiso para administrar usuarios."],
  ])("explains %s and keeps what was typed", async (code, message) => {
    signedIn();
    rpc.mockResolvedValue({ error: { code }, status: 400 });

    await expect(updateUser(previous, form(typed))).resolves.toEqual({
      attempt: 2,
      error: message,
      values: { fullName: "Ana", phone: "+56911111111", organization: "org-id" },
    });
  });

  it("reports an unknown failure as a service problem and logs it", async () => {
    signedIn();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { code: "XX000" }, status: 500 });

    await expect(updateUser(previous, form(typed))).resolves.toMatchObject({ error: SERVICE });
    expect(log).toHaveBeenCalled();
  });

  it("sends an anonymous person to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(updateUser(previous, form(typed))).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("setUserActive", () => {
  it.each([
    ["false", false, "Cuenta desactivada."],
    ["true", true, "Cuenta reactivada."],
  ])("sends %s", async (typed, active, done) => {
    signedIn();
    rpc.mockResolvedValue({ error: null, status: 204 });

    await expect(setUserActive(previous, form({ id: "user-id", active: typed }))).resolves.toEqual({
      attempt: 2,
      done,
    });
    expect(rpc).toHaveBeenCalledWith("set_user_active", { p_user_id: "user-id", p_active: active });
  });

  it("changes nothing without a clear state", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(setUserActive(previous, form({ id: "user-id" }))).resolves.toMatchObject({
      error: SERVICE,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("explains why the last operator stays", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: { code: "LT203" }, status: 400 });

    await expect(
      setUserActive(previous, form({ id: "user-id", active: "false" })),
    ).resolves.toMatchObject({
      error: "No se puede desactivar la última cuenta de Operaciones activa.",
    });
  });
});

describe("resendAccess", () => {
  it("asks the function and confirms", async () => {
    signedIn();
    invoke.mockResolvedValue({ data: { ok: true }, error: null });

    await expect(resendAccess(previous, form({ id: "user-id" }))).resolves.toEqual({
      attempt: 2,
      done: "Enviamos un enlace nuevo.",
    });
    expect(invoke).toHaveBeenCalledWith("resend-invitation", { body: { userId: "user-id" } });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it.each([
    [404, "unknown_user", "Ese usuario ya no existe. Vuelve a cargar la lista."],
    [409, "inactive", "La cuenta está desactivada. Reactívala antes de reenviar."],
    [409, "already_activated", "La persona ya creó su contraseña."],
    [409, "changed", "La cuenta cambió mientras se enviaba. Intenta de nuevo."],
    [429, "rate_limited", "Se alcanzó el límite de correos. Intenta de nuevo más tarde."],
    [403, "forbidden", "No tienes permiso para administrar usuarios."],
  ])("explains %i %s", async (status, error, message) => {
    signedIn();
    invoke.mockResolvedValue(refusal(status, { error }));

    await expect(resendAccess(previous, form({ id: "user-id" }))).resolves.toEqual({
      attempt: 2,
      error: message,
    });
  });

  it("reports an unreachable function", async () => {
    signedIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    invoke.mockResolvedValue({ data: null, error: { name: "FunctionsFetchError" } });

    await expect(resendAccess(previous, form({ id: "user-id" }))).resolves.toMatchObject({
      error: SERVICE,
    });
  });
});
