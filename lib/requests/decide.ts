"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { createClient } from "../supabase/server";

// `attempt` changes on every answer so a form can be rebuilt. `reason` is what was typed for a
// rejection that was refused, so nobody has to write it again.
export type DecisionState = {
  attempt: number;
  error?: string;
  done?: string;
  reason?: string;
};

type Decision = "aprobada" | "rechazada";

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const NOT_FOUND = "No encontramos la solicitud.";
const REASON_MISSING = "Ingresa el motivo del rechazo.";
const REASON_LONG = "El motivo tiene hasta 500 caracteres.";
const ALREADY_DECIDED = "Esta solicitud ya fue decidida.";
// Codes raised by decide_transport_request, which is the one that decides.
const REFUSALS = new Map([
  ["LT501", "Elige aprobar o rechazar."],
  ["LT502", NOT_FOUND],
  ["LT503", "Ingresa el motivo del rechazo (hasta 500 caracteres)."],
  ["LT504", ALREADY_DECIDED],
  ["42501", "No tienes permiso para decidir solicitudes."],
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLANK_EDGES = /^\s+|\s+$/g;
const MAX_REASON = 500;

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

// The lists and the details of both areas are rendered on the server and kept by the browser:
// without this a person could keep seeing the state from before the decision.
function refreshScreens() {
  for (const area of ["cliente", "ops"]) {
    revalidatePath(`/${area}/requests`, "page");
    revalidatePath(`/${area}/requests/[id]`, "page");
  }
}

async function decide(state: DecisionState, data: FormData, decision: Decision) {
  const attempt = state.attempt + 1;
  const typed = decision === "rechazada" ? field(data, "reason") : undefined;
  const refuse = (error: string): DecisionState =>
    typed === undefined ? { attempt, error } : { attempt, error, reason: typed };

  const requestId = field(data, "requestId");
  if (!UUID.test(requestId)) {
    return refuse(NOT_FOUND);
  }
  const reason = typed?.replace(BLANK_EDGES, "") ?? null;
  if (reason !== null && reason === "") {
    return refuse(REASON_MISSING);
  }
  if (reason !== null && reason.length > MAX_REASON) {
    return refuse(REASON_LONG);
  }

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return refuse(SERVICE_FAILURE);
  }
  if (!user) {
    redirect("/login");
  }

  const { error, status } = await supabase.rpc("decide_transport_request", {
    p_request_id: requestId,
    p_decision: decision,
    p_reason: reason,
  });
  if (error) {
    const refusal = REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
    if (error.code === "LT504") {
      refreshScreens();
    }
    if (!refusal) {
      logAuthFailure("decide-request", { name: error.code, status });
    }
    return refuse(refusal ?? SERVICE_FAILURE);
  }
  refreshScreens();
  return {
    attempt,
    done: decision === "aprobada" ? "Solicitud aprobada." : "Solicitud rechazada.",
  };
}

export async function approveRequest(state: DecisionState, data: FormData) {
  return decide(state, data, "aprobada");
}

export async function rejectRequest(state: DecisionState, data: FormData) {
  return decide(state, data, "rechazada");
}
