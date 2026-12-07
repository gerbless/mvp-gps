import { logAuthFailure } from "../auth/errors";
import type { Place } from "../requests/read";
import type { createClient } from "../supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// The most trips one screen shows, newest first.
export const TRIP_LIMIT = 100;

export type ListedTrip = {
  id: string;
  code: string;
  status: string;
  created_at: string;
  driver_id: string | null;
  vehicle: { plate: string } | null;
  request: {
    id: string;
    pickup_at: string;
    origin_address: string | null;
    destination_address: string | null;
    client: { name: string } | null;
    origin: Place;
    destination: Place;
  } | null;
};

const LIST_COLUMNS =
  "id, code, status, created_at, driver_id, vehicle:vehicles(plate), " +
  "request:transport_requests(id, pickup_at, origin_address, destination_address, " +
  "client:clients(name), origin:sites!origin_site_id(name, address), " +
  "destination:sites!destination_site_id(name, address))";

// The trips the session can read, newest first. Row level security decides which; this only
// lists. A failed read is null, which is not the same as no trips.
export async function listTrips(supabase: Supabase) {
  const { data, error, status } = await supabase
    .from("trips")
    .select(LIST_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(TRIP_LIMIT);
  if (error) {
    logAuthFailure("list-trips", { name: error.code, status });
    return null;
  }
  return data as unknown as ListedTrip[];
}
