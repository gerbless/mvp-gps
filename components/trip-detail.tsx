import Link from "next/link";
import { placeOf } from "@/components/request-list";
import { ExceptionForm, IncidentForm } from "@/components/trip-record-forms";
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
import type { RecordState } from "@/lib/trips/record-actions";
import {
  EXCEPTION_RULES,
  RECORD_LIMIT,
  buildTimeline,
  isTripOpen,
  ruleLabel,
  type TripException,
  type TripIncident,
} from "@/lib/trips/records";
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

type Records = {
  events: TripEvent[] | null;
  incidents: TripIncident[] | null;
  exceptions: TripException[] | null;
};

// The milestones, incidents and exceptions as one list from the oldest. A source that could not be
// read says so and the others are still shown.
function Timeline({ events, incidents, exceptions }: Records) {
  const entries = buildTimeline(events, incidents, exceptions);
  const notes = [
    events ? null : "No pudimos leer la cronología del viaje.",
    incidents ? null : "La cronología no incluye las incidencias: no pudimos leerlas.",
    exceptions ? null : "La cronología no incluye las excepciones: no pudimos leerlas.",
  ].filter((note) => note !== null);
  return (
    <>
      {notes.map((note) => (
        <p key={note} className={MUTED}>
          {note}
        </p>
      ))}
      {entries.length === 0 && notes.length === 0 ? (
        <p className={MUTED}>Este viaje aún no tiene eventos.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li
              key={`${entry.kind}-${entry.id}`}
              className="flex flex-col gap-0.5 border-l-2 pl-3 text-sm"
            >
              <span className="text-muted-foreground whitespace-nowrap">
                {formatSantiago(entry.at)}
              </span>
              {entry.kind === "event" ? (
                <>
                  <span className="font-medium">{change(entry.item)}</span>
                  <span className="text-muted-foreground">{author(entry.item)}</span>
                  {entry.item.reason ? <span>Motivo: {entry.item.reason}</span> : null}
                </>
              ) : entry.kind === "incident" ? (
                <>
                  <span className="font-medium">Incidencia · {entry.item.type}</span>
                  <span className="text-muted-foreground">
                    {entry.item.author?.full_name ?? "Sistema"}
                  </span>
                  <span>{entry.item.description}</span>
                </>
              ) : (
                <>
                  <span className="font-medium">
                    Excepción de {ruleLabel(entry.item.rule).toLowerCase()}
                  </span>
                  <span className="text-muted-foreground">
                    {entry.item.author?.full_name ?? "Sistema"}
                  </span>
                  <span>Motivo: {entry.item.reason}</span>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
      {events && events.length >= EVENT_LIMIT ? (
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

function Incidents({
  items,
  tripId,
  clientKey,
  open,
  register,
}: {
  items: TripIncident[] | null;
  tripId: string;
  clientKey: string;
  open: boolean;
  register: Actions["registerIncident"];
}) {
  return (
    <>
      {!items ? (
        <p className={MUTED}>No pudimos leer las incidencias del viaje.</p>
      ) : items.length === 0 ? (
        <p className={MUTED}>Este viaje aún no tiene incidencias.</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-0.5">
              <span className="font-medium">{item.type}</span>
              <span>{item.description}</span>
              <span className="text-muted-foreground">
                {item.author?.full_name ?? "Sistema"} · {formatSantiago(item.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {items && items.length >= RECORD_LIMIT ? (
        <p className={MUTED}>Se muestran las {RECORD_LIMIT} incidencias más antiguas.</p>
      ) : null}
      {open ? <IncidentForm tripId={tripId} clientKey={clientKey} register={register} /> : null}
    </>
  );
}

function Exceptions({
  items,
  tripId,
  open,
  authorize,
}: {
  items: TripException[] | null;
  tripId: string;
  open: boolean;
  authorize: Actions["authorizeException"];
}) {
  // Without the list we cannot tell which rules are free, so no form is offered then.
  const free = items
    ? EXCEPTION_RULES.filter((rule) => !items.some((item) => item.rule === rule))
    : [];
  return (
    <>
      {!items ? (
        <p className={MUTED}>No pudimos leer las excepciones del viaje.</p>
      ) : items.length === 0 ? (
        <p className={MUTED}>Este viaje aún no tiene excepciones.</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-0.5">
              <span className="font-medium">Excepción de {ruleLabel(item.rule).toLowerCase()}</span>
              <span>Motivo: {item.reason}</span>
              <span className="text-muted-foreground">
                {item.author?.full_name ?? "Sistema"} · {formatSantiago(item.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {items && items.length >= RECORD_LIMIT ? (
        <p className={MUTED}>Se muestran las {RECORD_LIMIT} excepciones más antiguas.</p>
      ) : null}
      {open && items && free.length > 0 ? (
        <ExceptionForm tripId={tripId} rules={free} authorize={authorize} />
      ) : null}
      {open && items && free.length === 0 ? (
        <p className={MUTED}>Ya están autorizadas la salida y la entrega.</p>
      ) : null}
    </>
  );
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

type Action = (state: RecordState, data: FormData) => Promise<RecordState>;
type Actions = { registerIncident: Action; authorizeException: Action };

// A trip for operations: its data, the timeline of its milestones, incidents and exceptions, its
// evidence, and the forms to register an incident or authorize an exception while the trip is
// open. Each source is null when its read failed, so each says so without hiding the rest.
// `incidentKey` is made by the server on each render, so sending the same form twice registers it once.
export function TripDetail({
  trip,
  events,
  evidence,
  incidents,
  exceptions,
  incidentKey,
  actions,
}: {
  trip: Trip;
  events: TripEvent[] | null;
  evidence: EvidenceItem[] | null;
  incidents: TripIncident[] | null;
  exceptions: TripException[] | null;
  incidentKey: string;
  actions: Actions;
}) {
  const open = isTripOpen(trip.status);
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
            {(exceptions ?? []).map((exception) => (
              <span
                key={exception.id}
                className="inline-block rounded-full border border-amber-500 px-2.5 py-0.5 text-xs font-medium"
              >
                Excepción de {ruleLabel(exception.rule).toLowerCase()}
              </span>
            ))}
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
          <CardDescription>
            Los hitos, las incidencias y las excepciones del viaje, del más antiguo al más reciente.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Timeline events={events} incidents={incidents} exceptions={exceptions} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Incidencias</CardTitle>
          <CardDescription>Lo que salió distinto a lo previsto, con su motivo.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Incidents
            items={incidents}
            tripId={trip.id}
            clientKey={incidentKey}
            open={open}
            register={actions.registerIncident}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Excepciones</CardTitle>
          <CardDescription>
            Reglas que Operaciones autorizó saltarse, con su motivo y su autor. No se modifican.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Exceptions
            items={exceptions}
            tripId={trip.id}
            open={open}
            authorize={actions.authorizeException}
          />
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
