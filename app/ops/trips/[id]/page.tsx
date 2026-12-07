import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { TripDetail } from "@/components/trip-detail";
import { requireRole } from "@/lib/auth/guard";
import { findTrip, listTripEvents, listTripEvidence } from "@/lib/trips/detail";
import { authorizeException, registerIncident } from "@/lib/trips/record-actions";
import { listTripExceptions, listTripIncidents } from "@/lib/trips/records";

export default async function OpsTripPage({ params }: { params: Promise<{ id: string }> }) {
  // A convenience only: row level security decides which trips, events and files are read.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id } = await params;
  const trip = await findTrip(access.supabase, id);
  if (trip === null) {
    return <AuthUnavailable />;
  }
  if (!trip) {
    notFound();
  }
  // Each read fails on its own: a timeline that cannot be read does not hide the evidence.
  const [events, evidence, incidents, exceptions] = await Promise.all([
    listTripEvents(access.supabase, trip.id),
    listTripEvidence(access.supabase, trip.id),
    listTripIncidents(access.supabase, trip.id),
    listTripExceptions(access.supabase, trip.id),
  ]);

  return (
    <main className="flex flex-1 justify-center p-6">
      <TripDetail
        trip={trip}
        events={events}
        evidence={evidence}
        incidents={incidents}
        exceptions={exceptions}
        incidentKey={crypto.randomUUID()}
        actions={{ registerIncident, authorizeException }}
      />
    </main>
  );
}
