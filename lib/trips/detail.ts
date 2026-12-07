import { logAuthFailure } from "../auth/errors";
import type { Place } from "../requests/read";
import type { createClient } from "../supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The most events and files one trip shows; the screen says so when it reaches them.
export const EVENT_LIMIT = 200;
export const EVIDENCE_LIMIT = 200;
// How long the link of a file opens it. Short: whoever has the link can read the file until then.
export const SIGNED_URL_SECONDS = 600;

export type TripDetail = {
  id: string;
  code: string;
  status: string;
  created_at: string;
  driver: { profile: { full_name: string } | null } | null;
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

export type TripEvent = {
  id: string;
  from_status: string | null;
  to_status: string;
  source: string | null;
  reason: string | null;
  created_at: string;
  actor: { full_name: string } | null;
};

// A file of evidence as the screen needs it. The path in the bucket stays here: the screen only
// gets the link, and `null` when the file could not be signed.
export type EvidenceItem = {
  id: string;
  stage: string;
  kind: string;
  signer_name: string | null;
  created_at: string;
  url: string | null;
};

const DETAIL_COLUMNS =
  "id, code, status, created_at, driver:drivers(profile:profiles(full_name)), " +
  "vehicle:vehicles(plate), " +
  "request:transport_requests(id, pickup_at, origin_address, destination_address, " +
  "client:clients(name), origin:sites!origin_site_id(name, address), " +
  "destination:sites!destination_site_id(name, address))";

const EVENT_COLUMNS =
  "id, from_status, to_status, source, reason, created_at, actor:profiles!actor_id(full_name)";

const EVIDENCE_COLUMNS = "id, stage, kind, storage_path, signer_name, created_at";

// One trip. Row level security decides whether the session can read it; this only asks. Undefined
// is a trip that does not exist, null a read that failed: they are not the same.
export async function findTrip(supabase: Supabase, id: string) {
  if (!UUID.test(id)) {
    return undefined;
  }
  const { data, error, status } = await supabase
    .from("trips")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    logAuthFailure("find-trip", { name: error.code, status });
    return null;
  }
  return (data as unknown as TripDetail | null) ?? undefined;
}

// The events of a trip from the oldest. Null is a failed read, not a trip without events.
export async function listTripEvents(supabase: Supabase, tripId: string) {
  const { data, error, status } = await supabase
    .from("trip_events")
    .select(EVENT_COLUMNS)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(EVENT_LIMIT);
  if (error) {
    logAuthFailure("list-trip-events", { name: error.code, status });
    return null;
  }
  return data as unknown as TripEvent[];
}

type EvidenceRow = {
  id: string;
  stage: string;
  kind: string;
  storage_path: string;
  signer_name: string | null;
  created_at: string;
};

// The evidence of a trip from the oldest, each file with a link that opens it for a short time. The
// link is made here, in the server, with the session of operations; the bucket stays private. A file
// that cannot be signed is left without a link and the rest keep theirs. Null is a failed read.
export async function listTripEvidence(supabase: Supabase, tripId: string) {
  const { data, error, status } = await supabase
    .from("evidence")
    .select(EVIDENCE_COLUMNS)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(EVIDENCE_LIMIT);
  if (error) {
    logAuthFailure("list-trip-evidence", { name: error.code, status });
    return null;
  }
  const rows = data as unknown as EvidenceRow[];
  const links = new Map<string, string>();
  if (rows.length > 0) {
    const signed = await supabase.storage.from("evidence").createSignedUrls(
      rows.map((row) => row.storage_path),
      SIGNED_URL_SECONDS,
    );
    if (signed.error) {
      logAuthFailure("sign-trip-evidence", {
        name: signed.error.name,
        status: (signed.error as { status?: number }).status,
      });
    }
    for (const entry of signed.data ?? []) {
      if (!entry.error && entry.path && entry.signedUrl) {
        links.set(entry.path, entry.signedUrl);
      }
    }
  }
  return rows.map<EvidenceItem>((row) => ({
    id: row.id,
    stage: row.stage,
    kind: row.kind,
    signer_name: row.signer_name,
    created_at: row.created_at,
    url: links.get(row.storage_path) ?? null,
  }));
}
