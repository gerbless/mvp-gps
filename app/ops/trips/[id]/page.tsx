import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { TripDetail } from "@/components/trip-detail";
import { requireRole } from "@/lib/auth/guard";
import { findTrip, listTripEvents, listTripEvidence } from "@/lib/trips/detail";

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
  const [events, evidence] = await Promise.all([
    listTripEvents(access.supabase, trip.id),
    listTripEvidence(access.supabase, trip.id),
  ]);

  return (
    <main className="flex flex-1 justify-center p-6">
      <TripDetail trip={trip} events={events} evidence={evidence} />
    </main>
  );
}
