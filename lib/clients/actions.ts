"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { canonicalRut } from "../rut";
import { createClient } from "../supabase/server";

// `attempt` changes on every answer so the form can be rebuilt with the values to show.
export type ClientState = {
  attempt: number;
  error?: string;
  done?: string;
  values?: Record<string, string>;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const FORBIDDEN = "No tienes permiso para administrar clientes.";
const UNKNOWN_CLIENT = "Ese cliente ya no existe. Vuelve a cargar la lista.";
// Row level security hides a row it does not allow: an update that changes nothing cannot say which.
const NOT_CHANGED_CLIENT =
  "No se pudo guardar: el cliente ya no existe o no tienes permiso para editarlo.";
const NOT_CHANGED_SITE =
  "No se pudo guardar: el sitio ya no existe o no tienes permiso para editarlo.";
const UNKNOWN_SITE = "Ese sitio ya no existe. Vuelve a cargar la lista.";
const CLIENT_NAME = "Ingresa el nombre de la organización (máximo 120 caracteres).";
const SITE_NAME = "Ingresa el nombre del sitio (máximo 120 caracteres).";
const RUT = "Ingresa un RUT válido, por ejemplo 76.123.456-7.";
const COORDINATES =
  "Ingresa las dos coordenadas, latitud entre -90 y 90 y longitud entre -180 y 180.";
const MAX_LENGTH = 120;

// What the database answers, by constraint: the database decides, this only explains.
const CONSTRAINTS = new Map([
  ["clients_rut_valid", RUT],
  ["clients_name_not_blank", CLIENT_NAME],
  ["sites_name_not_blank", SITE_NAME],
  ["sites_coordinates_valid", COORDINATES],
]);

type Failure = { code?: string; message?: string };

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

function fields(data: FormData, names: string[]) {
  return Object.fromEntries(names.map((name) => [name, field(data, name)]));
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

function explain(operation: string, error: Failure, status: number, foreign: string) {
  if (status === 401) {
    return SESSION_REFUSED;
  }
  const constraint = [...CONSTRAINTS].find(([name]) => error.message?.includes(name));
  const known =
    (error.code === "23514" && constraint?.[1]) ||
    (error.code === "23502" && RUT) ||
    (error.code === "23505" && "Ya existe una organización con ese nombre.") ||
    (error.code === "23503" && foreign) ||
    (error.code === "LT317" && "Un sitio no cambia de cliente.") ||
    (error.code === "42501" && FORBIDDEN);
  if (known) {
    return known;
  }
  // Only the code is logged: messages may carry personal data.
  logAuthFailure(operation, { name: error.code, status });
  return SERVICE_FAILURE;
}

// null when the client data is valid; otherwise what to tell the person.
function clientProblem(name: string, rut: string) {
  if (!name.trim() || name.trim().length > MAX_LENGTH) {
    return CLIENT_NAME;
  }
  return canonicalRut(rut) ? null : RUT;
}

// Latitude and longitude, both or none, as numbers the database accepts. A comma is a decimal point.
function coordinates(lat: string, lng: string) {
  const [a, b] = [lat, lng].map((value) => value.trim().replace(",", "."));
  if (!a && !b) {
    return { lat: null, lng: null };
  }
  const [la, lo] = [a, b].map((value) => (value === "" ? NaN : Number(value)));
  const valid =
    Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  return valid ? { lat: la, lng: lo } : null;
}

function siteProblem(name: string, lat: string, lng: string) {
  if (!name.trim() || name.trim().length > MAX_LENGTH) {
    return SITE_NAME;
  }
  return coordinates(lat, lng) ? null : COORDINATES;
}

function siteRow(data: FormData) {
  return {
    name: field(data, "name").trim(),
    address: field(data, "address").trim() || null,
    ...coordinates(field(data, "lat"), field(data, "lng"))!,
  };
}

export async function createClientRecord(state: ClientState, data: FormData): Promise<ClientState> {
  const values = fields(data, ["name", "rut"]);
  const attempt = state.attempt + 1;
  const problem = clientProblem(values.name, values.rut);
  if (problem) {
    return { attempt, error: problem, values };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE, values };
  }
  const { error, status } = await supabase
    .from("clients")
    .insert({ name: values.name.trim(), rut: canonicalRut(values.rut) })
    .select("id")
    .single();
  if (error) {
    return { attempt, error: explain("create-client", error, status, UNKNOWN_CLIENT), values };
  }
  revalidatePath("/ops/clients");
  return { attempt, done: "Cliente creado." };
}

export async function updateClientRecord(state: ClientState, data: FormData): Promise<ClientState> {
  const values = fields(data, ["name", "rut"]);
  const attempt = state.attempt + 1;
  const problem = clientProblem(values.name, values.rut);
  if (problem) {
    return { attempt, error: problem, values };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE, values };
  }
  const {
    data: updated,
    error,
    status,
  } = await supabase
    .from("clients")
    .update({ name: values.name.trim(), rut: canonicalRut(values.rut) })
    .eq("id", field(data, "id"))
    .select("id");
  if (error) {
    return { attempt, error: explain("update-client", error, status, UNKNOWN_CLIENT), values };
  }
  if (!updated?.length) {
    return { attempt, error: NOT_CHANGED_CLIENT, values };
  }
  // The name also appears on the pages of its sites and on the user screens.
  revalidatePath("/ops/clients", "layout");
  return { attempt, done: "Datos guardados." };
}

export async function createSite(state: ClientState, data: FormData): Promise<ClientState> {
  const values = fields(data, ["clientId", "name", "address", "lat", "lng"]);
  const attempt = state.attempt + 1;
  const problem = siteProblem(values.name, values.lat, values.lng);
  if (problem) {
    return { attempt, error: problem, values };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE, values };
  }
  const { error, status } = await supabase
    .from("sites")
    .insert({ client_id: values.clientId, ...siteRow(data) })
    .select("id")
    .single();
  if (error) {
    return { attempt, error: explain("create-site", error, status, UNKNOWN_CLIENT), values };
  }
  revalidatePath(`/ops/clients/${values.clientId}`);
  return { attempt, done: "Sitio creado." };
}

// The site is looked up under its client, and its client is never part of the change.
export async function updateSite(state: ClientState, data: FormData): Promise<ClientState> {
  const values = fields(data, ["id", "clientId", "name", "address", "lat", "lng"]);
  const attempt = state.attempt + 1;
  const problem = siteProblem(values.name, values.lat, values.lng);
  if (problem) {
    return { attempt, error: problem, values };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE, values };
  }
  const {
    data: updated,
    error,
    status,
  } = await supabase
    .from("sites")
    .update(siteRow(data))
    .eq("id", values.id)
    .eq("client_id", values.clientId)
    .select("id");
  if (error) {
    return { attempt, error: explain("update-site", error, status, UNKNOWN_SITE), values };
  }
  if (!updated?.length) {
    return { attempt, error: NOT_CHANGED_SITE, values };
  }
  revalidatePath(`/ops/clients/${values.clientId}`, "layout");
  return { attempt, done: "Datos guardados." };
}
