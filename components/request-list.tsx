import Link from "next/link";
import { RequestStatusBadge } from "@/components/request-status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { REQUEST_LIMIT, type ListedRequest } from "@/lib/requests/read";
import { REQUEST_STATUSES, statusLabel, type RequestStatus } from "@/lib/requests/status";
import { formatSantiago } from "@/lib/time/format";

const SUMMARY_LENGTH = 80;

// Where a request starts or ends: the saved site, else the address that was typed.
export function placeOf(site: { name: string } | null, address: string | null) {
  return site?.name ?? address ?? "Sitio no disponible";
}

export function cargoSummary(cargo: string) {
  return cargo.length > SUMMARY_LENGTH ? `${cargo.slice(0, SUMMARY_LENGTH).trimEnd()}…` : cargo;
}

// The requests of one area, with the state filter. `base` is the address of the list
// (`/cliente/requests` or `/ops/requests`); the detail of each one is `${base}/${id}`.
export function RequestList({
  requests,
  base,
  status,
  showClient,
}: {
  requests: ListedRequest[];
  base: string;
  status?: RequestStatus;
  showClient: boolean;
}) {
  const titles = ["Retiro", ...(showClient ? ["Cliente"] : []), "Ruta", "Carga", "Estado"];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Solicitudes</CardTitle>
        <CardDescription>
          Las solicitudes de transporte con su estado, las más nuevas primero.{" "}
          <Link href={`${base}/new`} className="underline">
            Nueva solicitud
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2 text-sm">
          <FilterLink href={base} current={!status} label="Todas" />
          {REQUEST_STATUSES.map((value) => (
            <FilterLink
              key={value}
              href={`${base}?estado=${value}`}
              current={status === value}
              label={statusLabel(value)}
            />
          ))}
        </nav>
        {requests.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {status ? "No hay solicitudes con ese estado." : "Aún no hay solicitudes."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  {titles.map((title) => (
                    <th key={title} scope="col" className="py-2 pr-4 font-medium">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id} className="border-t align-top">
                    <td className="py-2 pr-4 whitespace-nowrap">
                      <Link href={`${base}/${request.id}`} className="underline">
                        {formatSantiago(request.pickup_at)}
                      </Link>
                    </td>
                    {showClient ? (
                      <td className="py-2 pr-4">{request.client?.name ?? "—"}</td>
                    ) : null}
                    <td className="py-2 pr-4">
                      {placeOf(request.origin, request.origin_address)} →{" "}
                      {placeOf(request.destination, request.destination_address)}
                    </td>
                    <td className="py-2 pr-4">{cargoSummary(request.cargo_description)}</td>
                    <td className="py-2">
                      <RequestStatusBadge status={request.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {requests.length >= REQUEST_LIMIT ? (
          <p className="text-muted-foreground text-sm">
            Se muestran las {REQUEST_LIMIT} solicitudes más nuevas. Filtra por estado para ver
            otras.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function FilterLink({ href, current, label }: { href: string; current: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`rounded-full border px-3 py-1 ${current ? "bg-foreground text-background" : ""}`}
    >
      {label}
    </Link>
  );
}
