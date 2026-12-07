import Link from "next/link";
import { RequestDecision } from "@/components/request-decision";
import { RequestStatusBadge } from "@/components/request-status-badge";
import { placeOf } from "@/components/request-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DecisionState } from "@/lib/requests/decide";
import type { RequestContact, RequestDetail as Detail } from "@/lib/requests/read";
import { formatSantiago } from "@/lib/time/format";
import { tripStatusLabel } from "@/lib/trips/status";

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

// The trip the request gave birth to, as «V-0001 · Pendiente»; nothing when it has none.
function tripLine(request: Detail): [string, string][] {
  const trips = request.trips ?? [];
  return trips.length === 0
    ? []
    : [["Viaje", trips.map((trip) => `${trip.code} · ${tripStatusLabel(trip.status)}`).join(", ")]];
}

type Action = (state: DecisionState, data: FormData) => Promise<DecisionState>;

// Who decided is for operations only: `showClient` is true for them and no one else.
function decision(request: Detail, showWho: boolean): [string, string][] {
  if (!request.decided_at) {
    return [];
  }
  const when = formatSantiago(request.decided_at);
  return [
    ["Decidida", showWho && request.decider ? `${when} · ${request.decider.full_name}` : when],
  ];
}

// One request. `base` is the address of the list, to go back to it. Only operations passes
// `decide`, and the controls show while the request is waiting for a decision.
export function RequestDetail({
  request,
  base,
  showClient,
  decide,
}: {
  request: Detail;
  base: string;
  showClient: boolean;
  decide?: { approve: Action; reject: Action };
}) {
  const rows: [string, string][] = [
    ...(showClient ? ([["Cliente", request.client?.name ?? "—"]] as [string, string][]) : []),
    ["Origen", placeOf(request.origin, request.origin_address)],
    ["Destino", placeOf(request.destination, request.destination_address)],
    ["Retiro", formatSantiago(request.pickup_at)],
    ["Carga", request.cargo_description],
    ["Creada", formatSantiago(request.created_at)],
    ...decision(request, showClient),
    ...tripLine(request),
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
        {decide && request.status === "enviada" ? (
          <RequestDecision requestId={request.id} approve={decide.approve} reject={decide.reject} />
        ) : null}
      </CardContent>
    </Card>
  );
}
