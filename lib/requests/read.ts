import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RequestSite = { id: string; client_id: string; name: string; address: string | null };

// The saved sites the session can read: a client sees its own, operations see all. Row level
// security decides; this only lists. A failed read is null, which is not the same as no sites.
export async function listRequestSites(supabase: Supabase) {
  const { data, error, status } = await supabase
    .from("sites")
    .select("id, client_id, name, address")
    .order("name");
  if (error) {
    logAuthFailure("list-request-sites", { name: error.code, status });
    return null;
  }
  return data as RequestSite[];
}
