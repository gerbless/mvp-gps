import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";
import { listUsers } from "../users/list";
import { listVehicles } from "../vehicles/read";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// A trip is active from the acceptance to the arrival: the driver and the vehicle of one are busy.
const ACTIVE = ["aceptado", "en_origen", "en_transito", "en_destino"];

export type Assignable = {
  // Active and free: what a pending trip can be given.
  drivers: { id: string; name: string }[];
  vehicles: { id: string; plate: string }[];
  // Every driver by id, to name the one a trip already has.
  names: Record<string, string>;
};

// What operations can choose when assigning a trip. The database refuses an inactive resource
// whatever this lists; this only keeps the screen from offering what it would refuse. Null when
// anything cannot be read: a list that hid the busy ones would offer them.
export async function listAssignable(supabase: Supabase): Promise<Assignable | null> {
  const [users, vehicles, busy] = await Promise.all([
    listUsers(supabase),
    listVehicles(supabase),
    supabase.from("trips").select("driver_id, vehicle_id").in("status", ACTIVE),
  ]);
  if (!users || !vehicles) {
    return null;
  }
  if (busy.error) {
    logAuthFailure("list-active-trips", { name: busy.error.code, status: busy.status });
    return null;
  }

  const rows = busy.data as { driver_id: string | null; vehicle_id: string | null }[];
  const busyDrivers = new Set(rows.map((row) => row.driver_id));
  const busyVehicles = new Set(rows.map((row) => row.vehicle_id));
  const conductors = users.filter((user) => user.role === "conductor");

  return {
    drivers: conductors
      .filter((user) => user.active && !busyDrivers.has(user.id))
      .map((user) => ({ id: user.id, name: user.full_name })),
    vehicles: vehicles
      .filter((vehicle) => vehicle.active && !busyVehicles.has(vehicle.id))
      .map((vehicle) => ({ id: vehicle.id, plate: vehicle.plate })),
    names: Object.fromEntries(conductors.map((user) => [user.id, user.full_name])),
  };
}
