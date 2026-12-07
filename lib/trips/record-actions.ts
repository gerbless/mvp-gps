"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { createClient } from "../supabase/server";
import { EXCEPTION_RULES } from "./records";

// `attempt` changes on every answer so a form can be rebuilt. A refusal brings back what was sent
// in `values`, so the person does not write it again.
export type RecordState = {
  attempt: number;
  error?: string;
  done?: string;
  values?: Record<string, string>;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const NOT_FOUND = "No encontramos el viaje.";
const PICK_RULE = "Elige la regla que se exceptúa.";
const GIVE_REASON = "Escribe el motivo de la excepción.";

// Codes raised by register_incident and authorize_exception, which are the ones that decide.
const INCIDENT_REFUSALS = new Map([
  ["LT801", NOT_FOUND],
  ["LT802", "Este viaje ya está cerrado y no recibe incidencias."],
  ["LT803", "Elige el tipo y describe lo que pasó."],
  ["42501", "No tienes permiso para registrar incidencias."],
]);
const EXCEPTION_REFUSALS = new Map([
  ["LT801", NOT_FOUND],
  ["LT802", "Este viaje ya está cerrado y no recibe excepciones."],
  ["LT804", PICK_RULE],
  ["LT316", GIVE_REASON],
  ["42501", "Solo Operaciones puede autorizar excepciones."],
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

// Registers an incident of a trip. The key makes a retry of the same form answer the incident
// already registered; one that is not an id is not sent. The database decides who may and with what.
export async function registerIncident(state: RecordState, data: FormData): Promise<RecordState> {
  const attempt = state.attempt + 1;
  const tripId = field(data, "tripId");
  const type = field(data, "type");
  const description = field(data, "description");
  const refuse = (error: string): RecordState => ({
    attempt,
    error,
    values: { type, description },
  });

  const clientKey = field(data, "clientKey");
  if (!UUID.test(tripId)) {
    return refuse(NOT_FOUND);
  }
  if (!type.trim()) {
    return refuse("Elige el tipo de incidencia.");
  }
  if (!description.trim()) {
    return refuse("Describe lo que pasó.");
  }

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return refuse(SERVICE_FAILURE);
  }
  if (!user) {
    redirect("/login");
  }

  const { error, status } = await supabase.rpc("register_incident", {
    p_trip_id: tripId,
    p_type: type,
    p_description: description,
    p_client_key: UUID.test(clientKey) ? clientKey : null,
  });
  if (error) {
    const refusal =
      INCIDENT_REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
    if (error.code === "LT802") {
      revalidatePath(`/ops/trips/${tripId}`, "page");
    }
    if (!refusal) {
      logAuthFailure("register-incident", { name: error.code, status });
    }
    return refuse(refusal ?? SERVICE_FAILURE);
  }
  revalidatePath(`/ops/trips/${tripId}`, "page");
  return { attempt, done: "Incidencia registrada." };
}

// Authorizes the exception of a rule of a trip, in the name of whoever is signed in. The database
// decides who may, and answers the one that already exists when the rule was authorized before.
export async function authorizeException(state: RecordState, data: FormData): Promise<RecordState> {
  const attempt = state.attempt + 1;
  const tripId = field(data, "tripId");
  const rule = field(data, "rule");
  const reason = field(data, "reason");
  const refuse = (error: string): RecordState => ({ attempt, error, values: { rule, reason } });

  if (!UUID.test(tripId)) {
    return refuse(NOT_FOUND);
  }
  if (!(EXCEPTION_RULES as readonly string[]).includes(rule)) {
    return refuse(PICK_RULE);
  }
  if (!reason.trim()) {
    return refuse(GIVE_REASON);
  }

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return refuse(SERVICE_FAILURE);
  }
  if (!user) {
    redirect("/login");
  }

  const { error, status } = await supabase.rpc("authorize_exception", {
    p_trip_id: tripId,
    p_rule: rule,
    p_reason: reason,
  });
  if (error) {
    const refusal =
      EXCEPTION_REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
    if (error.code === "LT802") {
      revalidatePath(`/ops/trips/${tripId}`, "page");
    }
    if (!refusal) {
      logAuthFailure("authorize-exception", { name: error.code, status });
    }
    return refuse(refusal ?? SERVICE_FAILURE);
  }
  revalidatePath(`/ops/trips/${tripId}`, "page");
  return { attempt, done: "Excepción autorizada." };
}
