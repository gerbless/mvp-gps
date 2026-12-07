"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { normalizePhone } from "../phone";
import { createClient } from "../supabase/server";

export type ProfileValues = { fullName: string; phone: string };
// `attempt` changes on every answer so the form can be rebuilt with the values to show.
export type ProfileState = {
  attempt: number;
  error?: string;
  saved?: boolean;
  values?: ProfileValues;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
// Codes raised by update_own_profile, which is the one that validates.
const REFUSALS = new Map([
  ["LT101", "Ingresa tu nombre (máximo 120 caracteres)."],
  ["LT102", "El teléfono es obligatorio para conductores."],
  ["LT103", "Ingresa el teléfono en formato internacional, por ejemplo +56912345678."],
  ["42501", "No tienes un perfil activo. Pide ayuda a Operaciones."],
]);

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

export async function updateProfile(state: ProfileState, data: FormData): Promise<ProfileState> {
  const values = { fullName: field(data, "fullName"), phone: field(data, "phone") };
  const attempt = state.attempt + 1;

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return { attempt, values, error: SERVICE_FAILURE };
  }
  if (!user) {
    redirect("/login");
  }

  const { error, status } = await supabase.rpc("update_own_profile", {
    p_full_name: values.fullName,
    p_phone: normalizePhone(values.phone),
  });
  if (error) {
    const refusal = REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
    if (!refusal) {
      logAuthFailure("update-profile", { name: error.code, status });
    }
    return { attempt, values, error: refusal ?? SERVICE_FAILURE };
  }

  // The name also appears on the area home.
  revalidatePath("/", "layout");
  return { attempt, saved: true };
}
