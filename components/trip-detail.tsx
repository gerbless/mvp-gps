import Link from "next/link";
import { placeOf } from "@/components/request-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatSantiago } from "@/lib/time/format";
import {
  EVENT_LIMIT,
  EVIDENCE_LIMIT,
  type EvidenceItem,
  type TripDetail as Trip,
  type TripEvent,
} from "@/lib/trips/detail";
import { EVIDENCE_STAGES, evidenceKindLabel, evidenceStageLabel } from "@/lib/trips/evidence";
import { tripStatusLabel } from "@/lib/trips/status";

const SOURCES: Record<string, string> = { web: "Web", app: "App", system: "Sistema" };

const MUTED = "text-muted-foreground text-sm";

// One milestone as «Pendiente → Asignado»; the first one, which has no state before, as the birth.
function change(event: TripEvent) {
  return event.from_status
    ? `${tripStatusLabel(event.from_status)} → ${tripStatusLabel(event.to_status)}`
    : `Viaje creado · ${tripStatusLabel(event.to_status)}`;
}

// Who made it: the person, or the system when it was not a person.
const author = (event: TripEvent) =>
  event.actor?.full_name ?? SOURCES[event.source ?? "system"] ?? "Sistema";

function Timeline({ events }: { events: TripEvent[] | null }) {
  if (!events) {
    return <p className={MUTED}>No pudimos leer la cronología del viaje.</p>;
  }
  if (events.length === 0) {
    return <p className={MUTED}>Este viaje aún no tiene eventos.</p>;
  }
  return (
    <>
      <ol className="flex flex-col gap-3">
        {events.map((event) => (
          <li key={event.id} className="flex flex-col gap-0.5 border-l-2 pl-3 text-sm">
            <span className="text-muted-foreground whitespace-nowrap">
              {formatSantiago(event.created_at)}
            </span>
            <span className="font-medium">{change(event)}</span>
            <span className="text-muted-foreground">{author(event)}</span>
            {event.reason ? <span>Motivo: {event.reason}</span> : null}
          </li>
        ))}
      </ol>
      {events.length >= EVENT_LIMIT ? (
        <p className={MUTED}>Se muestran los {EVENT_LIMIT} eventos más antiguos.</p>
      ) : null}
    </>
  );
}

// The files of each stage in the order of a trip; a stage this version does not know comes after.
function groupByStage(items: EvidenceItem[]) {
  const known: readonly string[] = EVIDENCE_STAGES;
  const stages = [
    ...EVIDENCE_STAGES,
    ...[...new Set(items.map((item) => item.stage))].filter((stage) => !known.includes(stage)),
  ];
  return stages
    .map((stage) => ({ stage, items: items.filter((item) => item.stage === stage) }))
    .filter((group) => group.items.length > 0);
}

function Evidence({ items }: { items: EvidenceItem[] | null }) {
  if (!items) {
    return <p className={MUTED}>No pudimos leer la evidencia del viaje.</p>;
  }
  if (items.length === 0) {
    return <p className={MUTED}>Este viaje aún no tiene evidencia.</p>;
  }
  return (
    <>
      {groupByStage(items).map((group) => (
        <section key={group.stage} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{evidenceStageLabel(group.stage)}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {group.items.map((item) => (
              <li key={item.id} className="flex flex-wrap gap-x-3">
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    {evidenceKindLabel(item.kind)}
                  </a>
                ) : (
                  <span>{evidenceKindLabel(item.kind)} · no disponible</span>
                )}
                <span className="text-muted-foreground whitespace-nowrap">
                  {formatSantiago(item.created_at)}
                </span>
                {item.signer_name ? <span>Firmó {item.signer_name}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {items.length >= EVIDENCE_LIMIT ? (
        <p className={MUTED}>Se muestran los {EVIDENCE_LIMIT} archivos más antiguos.</p>
      ) : null}
    </>
  );
}

// A trip for operations: its data, the timeline of its milestones and its evidence. The timeline and
// the evidence are null when their read failed, so each says so without hiding the rest.
export function TripDetail({
  trip,
  events,
  evidence,
}: {
  trip: Trip;
  events: TripEvent[] | null;
  evidence: EvidenceItem[] | null;
}) {
  const request = trip.request;
  const route = request
    ? `${placeOf(request.origin, request.origin_address)} → ${placeOf(
        request.destination,
        request.destination_address,
      )}`
    : "—";
  return (
    <div className="flex w-full max-w-4xl flex-col gap-6">
      <Link href="/ops/trips" className="text-sm underline">
        ← Viajes
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3">
            {trip.code}
            <span className="inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium">
              {tripStatusLabel(trip.status)}
            </span>
          </CardTitle>
          <CardDescription>{request?.client?.name ?? "—"}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Retiro</dt>
              <dd>
                {request ? (
                  <Link href={`/ops/requests/${request.id}`} className="underline">
                    {formatSantiago(request.pickup_at)}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ruta</dt>
              <dd>{route}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Conductor</dt>
              <dd>{trip.driver?.profile?.full_name ?? "Sin asignar"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Vehículo</dt>
              <dd>{trip.vehicle?.plate ?? "Sin asignar"}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cronología</CardTitle>
          <CardDescription>Los hitos del viaje, del más antiguo al más reciente.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Timeline events={events} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Evidencia</CardTitle>
          <CardDescription>
            Los archivos del viaje por etapa. Cada enlace se abre por diez minutos.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Evidence items={evidence} />
        </CardContent>
      </Card>
    </div>
  );
}
