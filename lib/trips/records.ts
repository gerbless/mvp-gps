import { logAuthFailure } from "../auth/errors";
import type { createClient } from "../supabase/server";
import type { TripEvent } from "./detail";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// The most incidents and exceptions one trip shows.
export const RECORD_LIMIT = 200;

// The rules an exception frees, as the database knows them, and how they are written.
export const EXCEPTION_RULES = ["salida", "entrega"] as const;
export type ExceptionRule = (typeof EXCEPTION_RULES)[number];

const RULE_LABELS: Record<ExceptionRule, string> = { salida: "Salida", entrega: "Entrega" };

// A rule this version does not know is written as it came, so nothing is hidden.
export function ruleLabel(rule: string) {
  return (EXCEPTION_RULES as readonly string[]).includes(rule)
    ? RULE_LABELS[rule as ExceptionRule]
    : rule;
}

// What the form offers for the type of an incident. The database takes any text that is not empty.
export const INCIDENT_TYPES = [
  "Daño en la carga",
  "Responsable ausente",
  "Documento faltante",
  "Retraso",
  "Otro",
] as const;

// A closed, cancelled or rejected trip takes no more incidents or exceptions, as in the database.
const FINISHED = ["cerrado", "cancelado", "rechazado"];
export const isTripOpen = (status: string) => !FINISHED.includes(status);

export type TripIncident = {
  id: string;
  type: string;
  description: string;
  created_at: string;
  author: { full_name: string } | null;
};

export type TripException = {
  id: string;
  rule: string;
  reason: string;
  created_at: string;
  author: { full_name: string } | null;
};

const INCIDENT_COLUMNS = "id, type, description, created_at, author:profiles!created_by(full_name)";
const EXCEPTION_COLUMNS = "id, rule, reason, created_at, author:profiles!authorized_by(full_name)";

// The incidents of a trip from the oldest. Null is a failed read, not a trip without incidents.
export async function listTripIncidents(supabase: Supabase, tripId: string) {
  const { data, error, status } = await supabase
    .from("incidents")
    .select(INCIDENT_COLUMNS)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(RECORD_LIMIT);
  if (error) {
    logAuthFailure("list-trip-incidents", { name: error.code, status });
    return null;
  }
  return data as unknown as TripIncident[];
}

// The exceptions of a trip from the oldest, with who authorized each. Null is a failed read.
export async function listTripExceptions(supabase: Supabase, tripId: string) {
  const { data, error, status } = await supabase
    .from("trip_exceptions")
    .select(EXCEPTION_COLUMNS)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(RECORD_LIMIT);
  if (error) {
    logAuthFailure("list-trip-exceptions", { name: error.code, status });
    return null;
  }
  return data as unknown as TripException[];
}

export type TimelineEntry =
  | { kind: "event"; id: string; at: string; item: TripEvent }
  | { kind: "incident"; id: string; at: string; item: TripIncident }
  | { kind: "exception"; id: string; at: string; item: TripException };

// The milestones, incidents and exceptions of a trip as one list from the oldest. A source that
// could not be read (null) adds nothing; the sort is stable, so entries of the same hour keep the
// order of their source: milestones, incidents, exceptions.
export function buildTimeline(
  events: TripEvent[] | null,
  incidents: TripIncident[] | null,
  exceptions: TripException[] | null,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [
    ...(events ?? []).map((item) => ({
      kind: "event" as const,
      id: item.id,
      at: item.created_at,
      item,
    })),
    ...(incidents ?? []).map((item) => ({
      kind: "incident" as const,
      id: item.id,
      at: item.created_at,
      item,
    })),
    ...(exceptions ?? []).map((item) => ({
      kind: "exception" as const,
      id: item.id,
      at: item.created_at,
      item,
    })),
  ];
  return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
