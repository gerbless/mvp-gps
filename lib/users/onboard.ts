"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { normalizePhone } from "../phone";
import { createClient } from "../supabase/server";

const FIELDS = [
  "email",
  "fullName",
  "role",
  "organization",
  "clientName",
  "clientRut",
  "phone",
] as const;

export type OnboardValues = Partial<Record<(typeof FIELDS)[number], string>>;
// `attempt` changes on every answer so the form can be rebuilt with the values to show.
export type OnboardState = {
  attempt: number;
  error?: string;
  sentTo?: string;
  values?: OnboardValues;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const INVALID_FIELDS = new Map([
  ["email", "Ingresa un email válido."],
  ["fullName", "Ingresa el nombre completo."],
  ["role", "Elige un rol."],
  ["organization", "Elige una organización o escribe el nombre de la nueva."],
  ["clientRut", "Ingresa un RUT válido, por ejemplo 76.123.456-7."],
  ["phone", "Ingresa el teléfono en formato internacional, por ejemplo +56912345678."],
]);
const REFUSALS = new Map([
  ["account_exists", "Ya existe una cuenta con ese email. No se modificó nada."],
  [
    "account_without_profile",
    "La cuenta ya existe sin perfil y no se puede reemplazar. Pide ayuda al equipo técnico.",
  ],
  ["organization_exists", "Ya existe una organización con ese nombre. Elígela de la lista."],
  ["organization_missing", "La organización elegida ya no existe. Vuelve a cargar la página."],
  ["forbidden", "No tienes permiso para dar de alta usuarios."],
  ["unauthenticated", SESSION_REFUSED],
  ["rate_limited", "Se alcanzó el límite de correos. Intenta de nuevo más tarde."],
  ["creation_failed", "No se pudo completar el alta y no se creó nada. Intenta de nuevo."],
  [
    "incomplete",
    "El alta quedó incompleta y la cuenta puede estar sin perfil. Pide ayuda al equipo técnico.",
  ],
]);

async function explain(error: { name?: string; context?: unknown }) {
  const response = error.context instanceof Response ? error.context : null;
  const body = await response?.json().catch(() => null);
  const known =
    body?.error === "invalid" ? INVALID_FIELDS.get(body.field) : REFUSALS.get(body?.error);
  if (known) {
    return known;
  }
  // The platform rejects an expired token before the function runs.
  if (response?.status === 401) {
    return SESSION_REFUSED;
  }
  logAuthFailure("onboard-user", { name: error.name, status: response?.status });
  return SERVICE_FAILURE;
}

export async function onboardUser(state: OnboardState, data: FormData): Promise<OnboardState> {
  const values: OnboardValues = {};
  for (const field of FIELDS) {
    const value = data.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  const attempt = state.attempt + 1;

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return { attempt, values, error: SERVICE_FAILURE };
  }
  if (!user) {
    redirect("/login");
  }

  const creating = values.organization === "new";
  // Validation and authorization live in the function: this only carries the request.
  const { error } = await supabase.functions.invoke("onboard-user", {
    body: {
      email: values.email,
      fullName: values.fullName,
      role: values.role,
      phone: normalizePhone(values.phone ?? ""),
      clientId: creating ? "" : values.organization,
      clientName: creating ? values.clientName : "",
      clientRut: creating ? values.clientRut : "",
    },
  });
  if (error) {
    return { attempt, values, error: await explain(error) };
  }

  revalidatePath("/ops/users/new");
  return { attempt, sentTo: values.email?.trim() };
}
