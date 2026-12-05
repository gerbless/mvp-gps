import { afterEach, describe, expect, it, vi } from "vitest";
import { changePassword, setPassword, signIn, signOut } from "./actions";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  getUser: vi.fn(),
  getSession: vi.fn(),
  updateUser: vi.fn(),
}));

const createClient = vi.hoisted(() => vi.fn());
vi.mock("../supabase/server", () => ({
  createClient: async (options?: object) => {
    createClient(options);
    return { auth };
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const signedIn = { data: { user: { id: "user-1" } }, error: null };

afterEach(() => vi.resetAllMocks());

describe("signIn", () => {
  it("signs in with the trimmed email and goes home", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });

    await expect(
      signIn({}, form({ email: " ana@example.com ", password: " secret " })),
    ).rejects.toThrow(/^redirect:\/$/);
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "ana@example.com",
      password: " secret ",
    });
  });

  it("answers with one generic message and keeps the email", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: "Email not confirmed" } });

    await expect(
      signIn({}, form({ email: "ana@example.com", password: "wrong" })),
    ).resolves.toEqual({ error: "Email o contraseña incorrectos.", email: "ana@example.com" });
  });

  it.each([
    { name: "AuthRetryableFetchError", status: 0 },
    { name: "AuthUnknownError" },
    { name: "AuthApiError", status: 429 },
    { name: "AuthApiError", status: 500 },
  ])("does not blame the credentials when the service fails (%j)", async (error) => {
    auth.signInWithPassword.mockResolvedValue({ error });

    await expect(
      signIn({}, form({ email: "ana@example.com", password: "secret" })),
    ).resolves.toEqual({
      error: "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.",
      email: "ana@example.com",
    });
  });

  it("does not call Supabase when a field is missing", async () => {
    const state = await signIn({}, form({ email: "ana@example.com" }));

    expect(state.error).toBe("Ingresa tu email y contraseña.");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("signOut", () => {
  it("keeps the person informed when the session cannot be checked afterwards", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    auth.signOut.mockResolvedValue({ error: { name: "AuthApiError", status: 403 } });
    auth.getSession.mockResolvedValue({
      data: { session: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    });

    await expect(signOut()).rejects.toThrow("redirect:/?error=signout");
    expect(log).toHaveBeenCalledWith("Auth service failure", {
      operation: "sign-out",
      name: "AuthRetryableFetchError",
      status: 503,
    });
    log.mockRestore();
  });

  it("closes only this device's session and goes to the login page", async () => {
    auth.signOut.mockResolvedValue({ error: null });

    await expect(signOut()).rejects.toThrow(/^redirect:\/login$/);
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(createClient).toHaveBeenCalledExactlyOnceWith({ endingSession: true });
  });

  it("does not pretend to be signed out when the session remains", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth.signOut.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 0 } });
    auth.getSession.mockResolvedValue({ data: { session: {} }, error: null });

    await expect(signOut()).rejects.toThrow(/^redirect:\/\?error=signout$/);
  });

  it("says the service did not confirm when only this device could be closed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    auth.signOut.mockResolvedValue({ error: { name: "AuthRetryableFetchError", status: 503 } });
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });

    await expect(signOut()).rejects.toThrow(/^redirect:\/login\?error=signout$/);
    expect(log).toHaveBeenCalledWith("Auth service failure", {
      operation: "sign-out",
      name: "AuthRetryableFetchError",
      status: 503,
    });
  });

  it("reports the failure when the session survives a refused sign-out", async () => {
    auth.signOut.mockResolvedValue({ error: { name: "AuthApiError", status: 400 } });
    auth.getSession.mockResolvedValue({ data: { session: {} }, error: null });

    await expect(signOut()).rejects.toThrow(/^redirect:\/\?error=signout$/);
  });

  it("goes to the login page when the session was already revoked", async () => {
    auth.signOut.mockResolvedValue({ error: { name: "AuthApiError", status: 400 } });
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });

    await expect(signOut()).rejects.toThrow(/^redirect:\/login$/);
  });
});

describe("setPassword", () => {
  const valid = { password: "12345678", confirmation: "12345678" };

  it("saves the password and goes home", async () => {
    auth.getUser.mockResolvedValue(signedIn);
    auth.updateUser.mockResolvedValue({ error: null });

    await expect(setPassword({}, form(valid))).rejects.toThrow(/^redirect:\/$/);
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "12345678" });
  });

  it("sends visitors without a session to the login page", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(setPassword({}, form(valid))).rejects.toThrow("redirect:/login");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("asks to retry when the user cannot be read", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    });

    await expect(setPassword({}, form(valid))).resolves.toEqual({
      error: "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.",
    });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("explains a rejected password without saving it", async () => {
    auth.getUser.mockResolvedValue(signedIn);

    const state = await setPassword({}, form({ password: "12345678", confirmation: "other" }));

    expect(state.error).toBe("Las contraseñas no coinciden.");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    [
      "current_password_required",
      "Esta pantalla solo sirve para activar una invitación. Tu contraseña no cambió.",
    ],
    [
      "reauthentication_needed",
      "Tu sesión ya no es reciente y la contraseña no cambió. Si estás activando tu cuenta, pide ayuda a Operaciones.",
    ],
  ])("explains why the session cannot set a password (%s)", async (code, message) => {
    auth.getUser.mockResolvedValue(signedIn);
    auth.updateUser.mockResolvedValue({ error: { code, status: 400 } });

    await expect(setPassword({}, form(valid))).resolves.toEqual({ error: message });
  });

  it("does not blame the password when the service fails", async () => {
    auth.getUser.mockResolvedValue(signedIn);
    auth.updateUser.mockResolvedValue({ error: { status: 503 } });

    const state = await setPassword({}, form(valid));

    expect(state.error).toBe(
      "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.",
    );
  });

  it("reports when Supabase refuses the password", async () => {
    auth.getUser.mockResolvedValue(signedIn);
    auth.updateUser.mockResolvedValue({ error: { message: "weak password" } });

    const state = await setPassword({}, form(valid));

    expect(state.error).toBe("No se pudo guardar la contraseña. Prueba con una distinta.");
  });
});

describe("changePassword", () => {
  const valid = { current: "anterior-123", password: "12345678", confirmation: "12345678" };
  const SERVICE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";

  it("sends the current password and goes home with a confirmation", async () => {
    auth.getUser.mockResolvedValue(signedIn);
    auth.updateUser.mockResolvedValue({ error: null });

    await expect(changePassword({}, form(valid))).rejects.toThrow(/^redirect:\/\?notice=password$/);
    expect(auth.updateUser).toHaveBeenCalledWith({
      password: "12345678",
      current_password: "anterior-123",
    });
  });

  it("sends visitors without a session to the login page", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthSessionMissingError", status: 400 },
    });

    await expect(changePassword({}, form(valid))).rejects.toThrow("redirect:/login");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("asks to retry when the user cannot be read", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 500 } });

    await expect(changePassword({}, form(valid))).resolves.toEqual({ error: SERVICE });
  });

  it.each([
    [{ ...valid, current: "" }, "Ingresa tu contraseña actual."],
    [{ ...valid, confirmation: "otra-cosa" }, "Las contraseñas no coinciden."],
  ])("validates before calling Supabase (%j)", async (values, message) => {
    auth.getUser.mockResolvedValue(signedIn);

    await expect(changePassword({}, form(values))).resolves.toEqual({ error: message });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "current_password_invalid", status: 400 }, "La contraseña actual no es correcta."],
    [{ code: "same_password", status: 422 }, "La contraseña nueva debe ser distinta de la actual."],
    [
      { code: "reauthentication_needed", status: 400 },
      "Cierra la sesión, vuelve a entrar e intenta de nuevo.",
    ],
    [{ status: 503 }, SERVICE],
    [
      { code: "weak_password", status: 422 },
      "No se pudo guardar la contraseña. Prueba con una distinta.",
    ],
  ])("explains a refusal from Supabase (%j)", async (error, message) => {
    auth.getUser.mockResolvedValue(signedIn);
    auth.updateUser.mockResolvedValue({ error });

    await expect(changePassword({}, form(valid))).resolves.toEqual({ error: message });
  });
});
