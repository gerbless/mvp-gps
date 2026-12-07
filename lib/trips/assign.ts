"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAuthFailure } from "../auth/errors";
import { readUser } from "../auth/user";
import { createClient } from "../supabase/server";

// `attempt` changes on every answer so a form can be rebuilt.
export type AssignState = {
  attempt: number;
  error?: string;
  done?: string;
};

const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
const SESSION_REFUSED = "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
const NOT_FOUND = "No encontramos el viaje.";
const NOT_ASSIGNABLE = "Este viaje ya no se puede asignar.";
// Codes raised by assign_trip, which is the one that decides.
const REFUSALS = new Map([
  ["LT701", NOT_FOUND],
  ["LT702", NOT_ASSIGNABLE],
  ["LT703", "El conductor ya no está disponible. Elige otro."],
  ["LT704", "El vehículo ya no está disponible. Elige otro."],
  ["42501", "No tienes permiso para asignar viajes."],
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

// Assigns a driver and a vehicle to a trip. The database decides who may and with what; this only
// asks, and says why it was refused.
export async function assignTrip(state: AssignState, data: FormData): Promise<AssignState> {
  const attempt = state.attempt + 1;
  const refuse = (error: string): AssignState => ({ attempt, error });

  const tripId = field(data, "tripId");
  const driverId = field(data, "driverId");
  const vehicleId = field(data, "vehicleId");
  if (!UUID.test(tripId)) {
    return refuse(NOT_FOUND);
  }
  if (!UUID.test(driverId)) {
    return refuse("Elige un conductor.");
  }
  if (!UUID.test(vehicleId)) {
    return refuse("Elige un vehículo.");
  }

  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return refuse(SERVICE_FAILURE);
  }
  if (!user) {
    redirect("/login");
  }

  const { error, status } = await supabase.rpc("assign_trip", {
    p_trip_id: tripId,
    p_driver_id: driverId,
    p_vehicle_id: vehicleId,
  });
  if (error) {
    const refusal = REFUSALS.get(error.code) ?? (status === 401 ? SESSION_REFUSED : undefined);
    if (error.code === "LT702") {
      revalidatePath("/ops/trips", "page");
    }
    if (!refusal) {
      logAuthFailure("assign-trip", { name: error.code, status });
    }
    return refuse(refusal ?? SERVICE_FAILURE);
  }
  revalidatePath("/ops/trips", "page");
  return { attempt, done: "Viaje asignado." };
}
