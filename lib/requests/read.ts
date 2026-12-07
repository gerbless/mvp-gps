import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";
import type { RequestStatus } from "./status";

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

// The most requests one screen shows, newest first.
export const REQUEST_LIMIT = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Place = { name: string; address: string | null } | null;

export type ListedRequest = {
  id: string;
  status: string;
  pickup_at: string;
  cargo_description: string;
  origin_address: string | null;
  destination_address: string | null;
  created_at: string;
  client: { name: string } | null;
  origin: Place;
  destination: Place;
};

export type RequestTrip = { id: string; code: string; status: string };

export type RequestContact = { role: string; name: string; phone: string };

export type RequestDetail = ListedRequest & {
  reject_reason: string | null;
  decided_at: string | null;
  decider: { full_name: string } | null;
  request_contacts: RequestContact[];
  trips: RequestTrip[];
};

const LIST_COLUMNS =
  "id, status, pickup_at, cargo_description, origin_address, destination_address, created_at, " +
  "client:clients(name), origin:sites!origin_site_id(name, address), " +
  "destination:sites!destination_site_id(name, address)";

const DETAIL_COLUMNS =
  "id, status, pickup_at, cargo_description, origin_address, destination_address, created_at, " +
  "reject_reason, decided_at, decider:profiles!decided_by(full_name), client:clients(name), origin:sites!origin_site_id(name, address), " +
  "destination:sites!destination_site_id(name, address), request_contacts(role, name, phone), trips(id, code, status)";

// The requests the session can read, newest first: a client sees its own, operations see all.
// Row level security decides; this only lists. A failed read is null, not an empty list.
export async function listRequests(supabase: Supabase, status?: RequestStatus) {
  let query = supabase.from("transport_requests").select(LIST_COLUMNS);
  if (status) {
    query = query.eq("status", status);
  }
  const {
    data,
    error,
    status: code,
  } = await query.order("created_at", { ascending: false }).limit(REQUEST_LIMIT);
  if (error) {
    logAuthFailure("list-requests", { name: error.code, status: code });
    return null;
  }
  return data as unknown as ListedRequest[];
}

// Undefined when there is no such request or the session cannot see it, null when unreadable.
export async function findRequest(supabase: Supabase, id: string) {
  if (!UUID.test(id)) {
    return undefined;
  }
  const { data, error, status } = await supabase
    .from("transport_requests")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    logAuthFailure("find-request", { name: error.code, status });
    return null;
  }
  return (data as unknown as RequestDetail | null) ?? undefined;
}
