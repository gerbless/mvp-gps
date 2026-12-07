import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";
import { listUsers, type ListedUser } from "../users/list";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ListedDriver = ListedUser & { plates: string[] };

type OpenAssignment = {
  driver_id: string;
  vehicles: { plate: string } | { plate: string }[] | null;
};

// The drivers by name, each with the plates of the vehicles held now. Null when either read
// fails: a driver list that hides the vehicles would pass for drivers without one.
export async function listDrivers(supabase: Supabase) {
  const users = await listUsers(supabase);
  if (!users) {
    return null;
  }
  const { data, error, status } = await supabase
    .from("driver_vehicle_assignments")
    .select("driver_id, vehicles(plate)")
    .is("unassigned_at", null);
  if (error) {
    logAuthFailure("list-driver-assignments", { name: error.code, status });
    return null;
  }

  const plates = new Map<string, string[]>();
  for (const row of data as OpenAssignment[]) {
    const vehicle = Array.isArray(row.vehicles) ? row.vehicles[0] : row.vehicles;
    if (vehicle) {
      plates.set(row.driver_id, [...(plates.get(row.driver_id) ?? []), vehicle.plate]);
    }
  }
  return users
    .filter((user) => user.role === "conductor")
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"))
    .map((user) => ({ ...user, plates: (plates.get(user.id) ?? []).sort() }));
}
