import Link from "next/link";
import { placeOf } from "@/components/request-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TripAssign } from "@/components/trip-assign";
import type { AssignState } from "@/lib/trips/assign";
import type { Assignable } from "@/lib/trips/assignable";
import { TRIP_LIMIT, type ListedTrip } from "@/lib/trips/read";
import { tripStatusLabel } from "@/lib/trips/status";
import { formatSantiago } from "@/lib/time/format";

const TITLES = ["Código", "Retiro", "Cliente", "Ruta", "Estado", "Asignación"];

type Assign = (state: AssignState, data: FormData) => Promise<AssignState>;

// What a trip has: its driver and vehicle once assigned, or the way to assign a pending one. When
// the free resources could not be read, a pending trip says so instead of offering a form.
function Assignment({
  trip,
  assignable,
  assign,
}: {
  trip: ListedTrip;
  assignable: Assignable | null;
  assign: Assign;
}) {
  if (trip.driver_id && trip.vehicle) {
    const driver = assignable?.names[trip.driver_id];
    return <span>{driver ? `${driver} · ${trip.vehicle.plate}` : trip.vehicle.plate}</span>;
  }
  if (trip.status !== "pendiente") {
    return <span>—</span>;
  }
  if (!assignable) {
    return (
      <span className="text-muted-foreground text-sm">
        No pudimos leer los conductores y vehículos disponibles.
      </span>
    );
  }
  return <TripAssign tripId={trip.id} options={assignable} assign={assign} />;
}

// The trips of operations, newest first. The code of each one links to its detail and the pickup to its request.
export function TripList({
  trips,
  assignable,
  assign,
}: {
  trips: ListedTrip[];
  assignable: Assignable | null;
  assign: Assign;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Viajes</CardTitle>
        <CardDescription>
          Los viajes que nacen de las solicitudes aprobadas, los más nuevos primero.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {trips.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aún no hay viajes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  {TITLES.map((title) => (
                    <th key={title} scope="col" className="py-2 pr-4 font-medium">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trips.map((trip) => (
                  <tr key={trip.id} className="border-t align-top">
                    <td className="py-2 pr-4 font-medium whitespace-nowrap">
                      <Link href={`/ops/trips/${trip.id}`} className="underline">
                        {trip.code}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {trip.request ? (
                        <Link href={`/ops/requests/${trip.request.id}`} className="underline">
                          {formatSantiago(trip.request.pickup_at)}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 pr-4">{trip.request?.client?.name ?? "—"}</td>
                    <td className="py-2 pr-4">
                      {trip.request
                        ? `${placeOf(trip.request.origin, trip.request.origin_address)} → ${placeOf(
                            trip.request.destination,
                            trip.request.destination_address,
                          )}`
                        : "—"}
                    </td>
                    <td className="py-2 pr-4">
                      <span className="inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium">
                        {tripStatusLabel(trip.status)}
                      </span>
                    </td>
                    <td className="py-2">
                      <Assignment trip={trip} assignable={assignable} assign={assign} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {trips.length >= TRIP_LIMIT ? (
          <p className="text-muted-foreground text-sm">
            Se muestran los {TRIP_LIMIT} viajes más nuevos.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
