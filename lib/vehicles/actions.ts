"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { createClient } from "../supabase/server";
import { isVehicleKind } from "./kinds";

// `attempt` changes on every answer so the form can be rebuilt with the values to show.
export type VehicleState = {
  attempt: number;
  error?: string;
  done?: string;
  values?: Record<string, string>;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const FORBIDDEN = "No tienes permiso para administrar vehículos.";
const PLATE = "Ingresa la patente (con al menos una letra o un número, máximo 20 caracteres).";
const KIND = "Elige el tipo de vehículo.";
const DUPLICATE = "Ya existe un vehículo con esa patente.";
// Row level security hides a row it does not allow: an update that changes nothing cannot say which.
const NOT_CHANGED =
  "No se pudo guardar: el vehículo ya no existe o no tienes permiso para editarlo.";
const MAX_PLATE = 20;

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

// What the database answers: it decides, this only explains.
function explain(operation: string, error: Failure, status: number) {
  if (status === 401) {
    return SESSION_REFUSED;
  }
  const known =
    (error.code === "23505" && DUPLICATE) ||
    (error.code === "23514" && PLATE) ||
    (error.code === "22P02" && KIND) ||
    (error.code === "42501" && FORBIDDEN);
  if (known) {
    return known;
  }
  // Only the code is logged: messages may carry personal data.
  logAuthFailure(operation, { name: error.code, status });
  return SERVICE_FAILURE;
}

// null when the data is valid; otherwise what to tell the person. The plate is kept as typed
// (trimmed): the database decides whether it repeats another one.
function problem(plate: string, kind: string) {
  const trimmed = plate.trim();
  if (!/[\p{L}\p{N}]/u.test(trimmed) || trimmed.length > MAX_PLATE) {
    return PLATE;
  }
  return isVehicleKind(kind) ? null : KIND;
}

export async function createVehicle(state: VehicleState, data: FormData): Promise<VehicleState> {
  const values = fields(data, ["plate", "kind"]);
  const attempt = state.attempt + 1;
  const invalid = problem(values.plate, values.kind);
  if (invalid) {
    return { attempt, error: invalid, values };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE, values };
  }
  const { error, status } = await supabase
    .from("vehicles")
    .insert({ plate: values.plate.trim(), kind: values.kind })
    .select("id")
    .single();
  if (error) {
    return { attempt, error: explain("create-vehicle", error, status), values };
  }
  revalidatePath("/ops/vehicles");
  return { attempt, done: "Vehículo creado." };
}

// Only the plate and the kind: whether the vehicle is active has its own action.
export async function updateVehicle(state: VehicleState, data: FormData): Promise<VehicleState> {
  const values = fields(data, ["id", "plate", "kind"]);
  const attempt = state.attempt + 1;
  const invalid = problem(values.plate, values.kind);
  if (invalid) {
    return { attempt, error: invalid, values };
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
    .from("vehicles")
    .update({ plate: values.plate.trim(), kind: values.kind })
    .eq("id", values.id)
    .select("id");
  if (error) {
    return { attempt, error: explain("update-vehicle", error, status), values };
  }
  if (!updated?.length) {
    return { attempt, error: NOT_CHANGED, values };
  }
  revalidatePath("/ops/vehicles", "layout");
  return { attempt, done: "Datos guardados." };
}

// A vehicle is deactivated, never deleted: trips and assignments refer to it.
export async function setVehicleActive(state: VehicleState, data: FormData): Promise<VehicleState> {
  const attempt = state.attempt + 1;
  const value = field(data, "active");
  if (value !== "true" && value !== "false") {
    return { attempt, error: SERVICE_FAILURE };
  }
  const active = value === "true";

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE };
  }
  const {
    data: updated,
    error,
    status,
  } = await supabase.from("vehicles").update({ active }).eq("id", field(data, "id")).select("id");
  if (error) {
    return { attempt, error: explain("set-vehicle-active", error, status) };
  }
  if (!updated?.length) {
    return { attempt, error: NOT_CHANGED };
  }
  revalidatePath("/ops/vehicles", "layout");
  return { attempt, done: active ? "Vehículo activado." : "Vehículo desactivado." };
}
