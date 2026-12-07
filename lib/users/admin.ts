"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { normalizePhone } from "../phone";
import { createClient } from "../supabase/server";

export type AdminValues = { fullName: string; phone: string; organization: string };
// `attempt` changes on every answer so the form can be rebuilt with the values to show.
export type AdminState = { attempt: number; error?: string; done?: string; values?: AdminValues };

type Client = Awaited<ReturnType<typeof createClient>>;

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const FORBIDDEN = "No tienes permiso para administrar usuarios.";
const UNKNOWN_USER = "Ese usuario ya no existe. Vuelve a cargar la lista.";
// Codes raised by the database functions, which are the ones that decide.
const REFUSALS = new Map([
  ["LT101", "Ingresa el nombre (máximo 120 caracteres)."],
  ["LT102", "El teléfono es obligatorio para conductores."],
  ["LT103", "Ingresa el teléfono en formato internacional, por ejemplo +56912345678."],
  ["LT201", "Elige una organización existente."],
  ["LT202", UNKNOWN_USER],
  ["LT203", "No se puede desactivar la última cuenta de Operaciones activa."],
  ["42501", FORBIDDEN],
]);
const RESEND_REFUSALS = new Map([
  ["unknown_user", UNKNOWN_USER],
  ["inactive", "La cuenta está desactivada. Reactívala antes de reenviar."],
  ["already_activated", "La persona ya creó su contraseña."],
  ["changed", "La cuenta cambió mientras se enviaba. Intenta de nuevo."],
  ["rate_limited", "Se alcanzó el límite de correos. Intenta de nuevo más tarde."],
  ["forbidden", FORBIDDEN],
  ["unauthenticated", SESSION_REFUSED],
]);

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

// The client for a signed-in person, or null when the session cannot be read.
async function signedInClient() {
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return null;
  }
  if (!user) {
    redirect("/login");
  }
  return supabase;
}

async function save(supabase: Client, operation: string, name: string, args: object) {
  const { error, status } = await supabase.rpc(name, args);
  if (!error) {
    // Names, organizations and states also appear on other screens.
    revalidatePath("/", "layout");
    return undefined;
  }
  const refusal = REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
  if (!refusal) {
    logAuthFailure(operation, { name: error.code, status });
  }
  return refusal ?? SERVICE_FAILURE;
}

export async function updateUser(state: AdminState, data: FormData): Promise<AdminState> {
  const values = {
    fullName: field(data, "fullName"),
    phone: field(data, "phone"),
    organization: field(data, "organization"),
  };
  const attempt = state.attempt + 1;
  const supabase = await signedInClient();
  const error = supabase
    ? await save(supabase, "update-user", "admin_update_user", {
        p_user_id: field(data, "id"),
        p_full_name: values.fullName,
        p_phone: normalizePhone(values.phone),
        p_client_id: values.organization || null,
      })
    : SERVICE_FAILURE;
  return error ? { attempt, error, values } : { attempt, done: "Datos guardados." };
}

export async function setUserActive(state: AdminState, data: FormData): Promise<AdminState> {
  const attempt = state.attempt + 1;
  const wanted = field(data, "active");
  if (wanted !== "true" && wanted !== "false") {
    logAuthFailure("set-user-active", { name: "invalid_state" });
    return { attempt, error: SERVICE_FAILURE };
  }
  const active = wanted === "true";
  const supabase = await signedInClient();
  const error = supabase
    ? await save(supabase, "set-user-active", "set_user_active", {
        p_user_id: field(data, "id"),
        p_active: active,
      })
    : SERVICE_FAILURE;
  if (error) {
    return { attempt, error };
  }
  return { attempt, done: active ? "Cuenta reactivada." : "Cuenta desactivada." };
}

export async function resendAccess(state: AdminState, data: FormData): Promise<AdminState> {
  const attempt = state.attempt + 1;
  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE };
  }
  const { error } = await supabase.functions.invoke("resend-invitation", {
    body: { userId: field(data, "id") },
  });
  if (!error) {
    revalidatePath("/", "layout");
    return { attempt, done: "Enviamos un enlace nuevo." };
  }

  const response = error.context instanceof Response ? error.context : null;
  const body = await response?.json().catch(() => null);
  // The platform rejects an expired token before the function runs.
  const refusal =
    RESEND_REFUSALS.get(body?.error) ?? (response?.status === 401 ? SESSION_REFUSED : undefined);
  if (!refusal) {
    logAuthFailure("resend-invitation", { name: error.name, status: response?.status });
  }
  return { attempt, error: refusal ?? SERVICE_FAILURE };
}
