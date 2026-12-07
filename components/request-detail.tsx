import Link from "next/link";
import { RequestStatusBadge } from "@/components/request-status-badge";
import { placeOf } from "@/components/request-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RequestContact, RequestDetail as Detail } from "@/lib/requests/read";
import { formatSantiago } from "@/lib/time/format";

const GROUPS = [
  { role: "responsable_origen", title: "Responsable en origen" },
  { role: "responsable_destino", title: "Responsable en destino" },
  { role: "aviso", title: "Avisos" },
] as const;

// The contacts of a request grouped by role, each group by name. Roles the app does not know
// are left out; empty groups too.
export function groupContacts(contacts: RequestContact[]) {
  return GROUPS.map(({ role, title }) => ({
    title,
    people: contacts
      .filter((contact) => contact.role === role)
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
  })).filter((group) => group.people.length > 0);
}

// One request, read only. `base` is the address of the list, to go back to it.
export function RequestDetail({
  request,
  base,
  showClient,
}: {
  request: Detail;
  base: string;
  showClient: boolean;
}) {
  const rows: [string, string][] = [
    ...(showClient ? ([["Cliente", request.client?.name ?? "—"]] as [string, string][]) : []),
    ["Origen", placeOf(request.origin, request.origin_address)],
    ["Destino", placeOf(request.destination, request.destination_address)],
    ["Retiro", formatSantiago(request.pickup_at)],
    ["Carga", request.cargo_description],
    ["Creada", formatSantiago(request.created_at)],
  ];

  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <CardTitle>Solicitud</CardTitle>
        <CardDescription>
          <Link href={base} className="underline">
            Volver a solicitudes
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <RequestStatusBadge status={request.status} />
          {request.reject_reason ? (
            <p className="text-sm">
              <span className="font-medium">Motivo del rechazo:</span> {request.reject_reason}
            </p>
          ) : null}
        </div>
        <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="break-words whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
        {groupContacts(request.request_contacts).map((group) => (
          <section key={group.title} className="flex flex-col gap-1 text-sm">
            <h2 className="font-medium">{group.title}</h2>
            <ul className="flex flex-col gap-1">
              {group.people.map((person) => (
                <li key={`${person.name}${person.phone}`}>
                  {person.name} · {person.phone}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
