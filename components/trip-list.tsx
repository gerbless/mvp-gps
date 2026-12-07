import Link from "next/link";
import { placeOf } from "@/components/request-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TRIP_LIMIT, type ListedTrip } from "@/lib/trips/read";
import { tripStatusLabel } from "@/lib/trips/status";
import { formatSantiago } from "@/lib/time/format";

const TITLES = ["Código", "Retiro", "Cliente", "Ruta", "Estado"];

// The trips of operations, newest first. The pickup of each one links to its request.
export function TripList({ trips }: { trips: ListedTrip[] }) {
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
                    <td className="py-2 pr-4 font-medium whitespace-nowrap">{trip.code}</td>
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
                    <td className="py-2">
                      <span className="inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium">
                        {tripStatusLabel(trip.status)}
                      </span>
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
