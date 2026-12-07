import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";
import { findUser, listUsers, type ListedUser } from "../users/list";
import { listVehicles, type ListedVehicle } from "../vehicles/read";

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

export type HeldVehicle = { id: string; plate: string; kind: string };
export type DriverDetail = {
  driver: ListedUser;
  held: HeldVehicle[];
  // Active vehicles the driver does not hold yet.
  assignable: ListedVehicle[];
};

// One driver with the vehicles held now and the ones that could be added. Undefined when the id
// is not a driver, null when anything cannot be read: a partial page would pass for a full one.
export async function findDriver(supabase: Supabase, id: string) {
  const driver = await findUser(supabase, id);
  if (driver === null) {
    return null;
  }
  if (!driver || driver.role !== "conductor") {
    return undefined;
  }

  const { data, error, status } = await supabase
    .from("driver_vehicle_assignments")
    .select("vehicles(id, plate, kind)")
    .eq("driver_id", id)
    .is("unassigned_at", null);
  if (error) {
    logAuthFailure("list-driver-vehicles", { name: error.code, status });
    return null;
  }
  const vehicles = await listVehicles(supabase);
  if (!vehicles) {
    return null;
  }

  const held = (data as unknown as { vehicles: HeldVehicle | HeldVehicle[] | null }[])
    .map((row) => (Array.isArray(row.vehicles) ? row.vehicles[0] : row.vehicles))
    .filter((vehicle): vehicle is HeldVehicle => Boolean(vehicle))
    .sort((a, b) => a.plate.localeCompare(b.plate));
  const heldIds = new Set(held.map((vehicle) => vehicle.id));
  return {
    driver,
    held,
    assignable: vehicles.filter((vehicle) => vehicle.active && !heldIds.has(vehicle.id)),
  } satisfies DriverDetail;
}
