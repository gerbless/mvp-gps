import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ListedVehicle = { id: string; plate: string; kind: string; active: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = "id, plate, kind, active";

// Reads are for the screens only: row level security decides what a session may see. A failed
// read is null, which is not the same as an empty list.
function fail<T>(operation: string, error: { code?: string }, status: number): T | null {
  logAuthFailure(operation, { name: error.code, status });
  return null;
}

export async function listVehicles(supabase: Supabase) {
  const { data, error, status } = await supabase.from("vehicles").select(COLUMNS).order("plate");
  return error ? fail<ListedVehicle[]>("list-vehicles", error, status) : (data as ListedVehicle[]);
}

// Undefined when there is no such vehicle, null when unreadable.
export async function findVehicle(supabase: Supabase, id: string) {
  if (!UUID.test(id)) {
    return undefined;
  }
  const { data, error, status } = await supabase
    .from("vehicles")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return fail<ListedVehicle>("find-vehicle", error, status);
  }
  return (data as ListedVehicle | null) ?? undefined;
}
