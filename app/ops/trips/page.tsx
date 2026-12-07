import { AuthUnavailable } from "@/components/auth-unavailable";
import { TripList } from "@/components/trip-list";
import { requireRole } from "@/lib/auth/guard";
import { assignTrip } from "@/lib/trips/assign";
import { listAssignable } from "@/lib/trips/assignable";
import { listTrips } from "@/lib/trips/read";

export default async function OpsTripsPage() {
  // A convenience only: row level security decides which trips are read.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const trips = await listTrips(access.supabase);
  if (!trips) {
    return <AuthUnavailable />;
  }
  // Only the form of a pending trip needs it, and a failed read leaves the list readable.
  const assignable = await listAssignable(access.supabase);

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="flex w-full max-w-4xl flex-col gap-6">
        <TripList trips={trips} assignable={assignable} assign={assignTrip} />
      </div>
    </main>
  );
}
