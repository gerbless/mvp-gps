import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ListedClient = { id: string; name: string; rut: string };
export type ListedSite = {
  id: string;
  client_id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITE_COLUMNS = "id, client_id, name, address, lat, lng";

// Reads are for the screens only: row level security decides what a session may see. A failed
// read is null, which is not the same as an empty list.
function fail<T>(operation: string, error: { code?: string }, status: number): T | null {
  logAuthFailure(operation, { name: error.code, status });
  return null;
}

export async function listClients(supabase: Supabase) {
  const { data, error, status } = await supabase
    .from("clients")
    .select("id, name, rut")
    .order("name");
  return error ? fail<ListedClient[]>("list-clients", error, status) : (data as ListedClient[]);
}

// Undefined when there is no such client, null when unreadable.
export async function findClient(supabase: Supabase, id: string) {
  if (!UUID.test(id)) {
    return undefined;
  }
  const { data, error, status } = await supabase
    .from("clients")
    .select("id, name, rut")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return fail<ListedClient>("find-client", error, status);
  }
  return (data as ListedClient | null) ?? undefined;
}

export async function listSites(supabase: Supabase, clientId: string) {
  const { data, error, status } = await supabase
    .from("sites")
    .select(SITE_COLUMNS)
    .eq("client_id", clientId)
    .order("name");
  return error ? fail<ListedSite[]>("list-sites", error, status) : (data as ListedSite[]);
}

// Undefined when the site does not exist under that client, null when unreadable.
export async function findSite(supabase: Supabase, clientId: string, siteId: string) {
  if (!UUID.test(siteId)) {
    return undefined;
  }
  const { data, error, status } = await supabase
    .from("sites")
    .select(SITE_COLUMNS)
    .eq("id", siteId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) {
    return fail<ListedSite>("find-site", error, status);
  }
  return (data as ListedSite | null) ?? undefined;
}
