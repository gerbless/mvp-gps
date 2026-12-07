"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { createClient } from "../supabase/server";

// `attempt` changes on every answer so the form can be rebuilt after each one.
export type DriverVehicleState = { attempt: number; error?: string; done?: string };

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const FORBIDDEN = "No tienes permiso para asignar vehículos.";
const CHOOSE = "Elige un vehículo.";
const ALREADY_HELD = "El conductor ya tiene ese vehículo.";
const GONE = "No se pudo asignar: el vehículo o el conductor ya no existe.";
const INACTIVE = "Ese vehículo está desactivado. Actívalo antes de asignarlo.";
const TRIP_IN_PROGRESS = "No se puede quitar: hay un viaje sin terminar con este vehículo.";
// Row level security hides a row it does not allow: an update that changes nothing cannot say which.
const NOT_CLOSED = "No se pudo quitar: la asignación ya no existía o no tienes permiso.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Failure = { code?: string };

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

// What the database answers: it decides, this only explains.
function explain(operation: string, error: Failure, status: number) {
  if (status === 401) {
    return SESSION_REFUSED;
  }
  const known =
    (error.code === "23505" && ALREADY_HELD) ||
    (error.code === "23503" && GONE) ||
    (error.code === "42501" && FORBIDDEN) ||
    (error.code === "22P02" && CHOOSE) ||
    (error.code === "LT304" && TRIP_IN_PROGRESS);
  if (known) {
    return known;
  }
  // Only the code is logged: messages may carry personal data.
  logAuthFailure(operation, { name: error.code, status });
  return SERVICE_FAILURE;
}

// The database stamps the date and the author of every change; the form only names the pair.
export async function assignVehicle(
  state: DriverVehicleState,
  data: FormData,
): Promise<DriverVehicleState> {
  const attempt = state.attempt + 1;
  const driverId = field(data, "driverId");
  const vehicleId = field(data, "vehicleId");
  if (!UUID.test(vehicleId)) {
    return { attempt, error: CHOOSE };
  }
  if (!UUID.test(driverId)) {
    return { attempt, error: SERVICE_FAILURE };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE };
  }
  // The screen only offers active vehicles; one deactivated since is refused here.
  const vehicle = await supabase
    .from("vehicles")
    .select("active")
    .eq("id", vehicleId)
    .maybeSingle();
  if (vehicle.error) {
    return { attempt, error: explain("read-vehicle-to-assign", vehicle.error, vehicle.status) };
  }
  if (!vehicle.data) {
    return { attempt, error: GONE };
  }
  if (!vehicle.data.active) {
    return { attempt, error: INACTIVE };
  }

  const { error, status } = await supabase
    .from("driver_vehicle_assignments")
    .insert({ driver_id: driverId, vehicle_id: vehicleId })
    .select("id")
    .single();
  if (error) {
    return { attempt, error: explain("assign-vehicle", error, status) };
  }
  revalidatePath("/ops/drivers", "layout");
  return { attempt, done: "Vehículo asignado." };
}

// An assignment is closed, never deleted: the history stays. The database sets the real date and
// refuses while an unfinished trip uses the pair.
export async function unassignVehicle(
  state: DriverVehicleState,
  data: FormData,
): Promise<DriverVehicleState> {
  const attempt = state.attempt + 1;
  const driverId = field(data, "driverId");
  const vehicleId = field(data, "vehicleId");
  if (!UUID.test(driverId) || !UUID.test(vehicleId)) {
    return { attempt, error: SERVICE_FAILURE };
  }

  const supabase = await signedInClient();
  if (!supabase) {
    return { attempt, error: SERVICE_FAILURE };
  }
  const {
    data: closed,
    error,
    status,
  } = await supabase
    .from("driver_vehicle_assignments")
    .update({ unassigned_at: new Date().toISOString() })
    .eq("driver_id", driverId)
    .eq("vehicle_id", vehicleId)
    .is("unassigned_at", null)
    .select("id");
  if (error) {
    return { attempt, error: explain("unassign-vehicle", error, status) };
  }
  if (!closed?.length) {
    return { attempt, error: NOT_CLOSED };
  }
  revalidatePath("/ops/drivers", "layout");
  return { attempt, done: "Vehículo quitado." };
}
