import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateProfile } from "./profile";

const getUser = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock("../supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const signedIn = () => getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.append(name, value);
  return data;
}
const values = { fullName: "Ana Pérez", phone: "+56 9 1234 5678" };
const save = (data = form(values)) => updateProfile({ attempt: 0 }, data);

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("updateProfile", () => {
  it("sends only the name and phone to the database and confirms", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: null, status: 204 });

    const state = await save(form({ ...values, role: "operaciones", id: "other" }));

    expect(rpc).toHaveBeenCalledWith("update_own_profile", {
      p_full_name: "Ana Pérez",
      p_phone: "+56912345678",
    });
    expect(state).toEqual({ attempt: 1, saved: true });
    expect(revalidatePath).toHaveBeenCalled();
  });

  it.each([
    ["9 1234 5678", "+56912345678"],
    ["56912345678", "+56912345678"],
    ["+56 (9) 1234-5678", "+56912345678"],
    ["", ""],
    ["llamar luego", "llamar luego"],
  ])("sends the phone %j as %j", async (typed, sent) => {
    signedIn();
    rpc.mockResolvedValue({ error: null, status: 204 });

    await save(form({ ...values, phone: typed }));

    expect(rpc.mock.calls[0][1].p_phone).toBe(sent);
  });

  it("keeps the phone as it was typed when the database refuses it", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: { code: "LT103" }, status: 400 });

    const state = await save(form({ ...values, phone: "9 1234 567" }));

    expect(state.values).toEqual({ ...values, phone: "9 1234 567" });
  });

  it.each([
    ["LT101", "Ingresa tu nombre (máximo 120 caracteres)."],
    ["LT102", "El teléfono es obligatorio para conductores."],
    ["LT103", "Ingresa el teléfono en formato internacional, por ejemplo +56912345678."],
    ["42501", "No tienes un perfil activo. Pide ayuda a Operaciones."],
  ])("explains the refusal %s and keeps what was typed", async (code, message) => {
    signedIn();
    rpc.mockResolvedValue({ error: { code }, status: 400 });

    expect(await save()).toEqual({ attempt: 1, error: message, values });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports any other failure as a service failure and logs it without personal data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn();
    rpc.mockResolvedValue({ error: { code: "PGRST202", message: "Ana Pérez" }, status: 404 });

    const state = await save();

    expect(state.error).toBe(
      "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.",
    );
    expect(state.values).toEqual(values);
    expect(JSON.stringify(log.mock.calls)).toContain("update-profile");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Ana");
  });

  it("asks to sign in again when the token is rejected", async () => {
    signedIn();
    rpc.mockResolvedValue({ error: { code: "PGRST301" }, status: 401 });

    expect((await save()).error).toBe("Tu sesión ya no es válida. Vuelve a iniciar sesión.");
  });

  it("sends a visitor without a session to login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    await expect(save()).rejects.toThrow("redirect:/login");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not treat an outage as signed out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 503 },
    });

    expect((await save()).error).toContain("No pudimos conectar con el servicio.");
    expect(rpc).not.toHaveBeenCalled();
  });
});

// The rule lives in the database and in the onboard-user function; they must not drift.
describe("phone rule", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const pattern = (text: string, expression: RegExp) => new RegExp(expression.exec(text)![1]);
  const onboarding = pattern(
    source("../../supabase/functions/onboard-user/handler.ts"),
    /const PHONE = \/(.+)\/;/,
  );
  const database = pattern(
    source("../../supabase/migrations/20261205180000_own_profile.sql"),
    /new_phone !~ '(.+)'/,
  );

  it.each(["+56912345678", "+12345678", "+123456789012345"])("accepts %s in both", (phone) => {
    expect([onboarding.test(phone), database.test(phone)]).toEqual([true, true]);
  });

  it.each(["912345678", "+0123456789", "+1234567", "+1234567890123456", "+56 912345678", ""])(
    "rejects %j in both",
    (phone) => {
      expect([onboarding.test(phone), database.test(phone)]).toEqual([false, false]);
    },
  );
});
