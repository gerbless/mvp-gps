"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/ui/select-class";
import { PHONE_HINT, PHONE_PATTERN } from "@/lib/phone";
import type { RequestState } from "@/lib/requests/actions";
import { MAX_NOTICES } from "@/lib/requests/fields";
import type { RequestSite } from "@/lib/requests/read";

const initialState: RequestState = { attempt: 0 };
const TOUCH = "h-11";
const TOUCH_SELECT = SELECT_CLASS.replace("h-9", TOUCH);
const OTHER_ADDRESS = "Escribir otra dirección";
const TEXT_AREA =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border px-3 py-2 text-base outline-none focus-visible:ring-3 md:text-sm";

type Action = (state: RequestState, data: FormData) => Promise<RequestState>;
type Values = Record<string, string>;

// The saved sites to offer: the ones of the chosen client, or all of them when the person files
// for its own organization (undefined) and row level security already limited them.
export function sitesOf(sites: RequestSite[], clientId: string | undefined) {
  return clientId === undefined ? sites : sites.filter((site) => site.client_id === clientId);
}

// One row more or fewer of notice contacts, never fewer than one nor more than the maximum.
export function nextRows(current: number, step: 1 | -1) {
  return Math.min(Math.max(current + step, 1), MAX_NOTICES);
}

// The creation key the form holds: the one of the request just filed (a new one) or the one of an
// attempt that was refused (so a retry is the same attempt). Empty before the first attempt.
export function keyFor(state: RequestState) {
  return state.key ?? state.values?.creationKey ?? "";
}

// Gives the first attempt its key when it is sent, in the browser. A key made by the server
// could come back from the page cache after it was used, and a new request would be taken for
// the old one. The same form keeps its key, so a double tap or a retry is one attempt.
export function fillKey(form: { elements: { namedItem: (name: string) => unknown } }) {
  const input = form.elements.namedItem("creationKey") as { value: string } | null;
  if (input && input.value === "") {
    input.value = crypto.randomUUID();
  }
}

// The rows of notice contacts to show again after an answer: up to the last one with something typed.
function noticeRows(values: Values) {
  for (let row = MAX_NOTICES; row > 1; row--) {
    if (values[`avisoName${row}`] || values[`avisoPhone${row}`]) {
      return row;
    }
  }
  return 1;
}

function TextField({
  name,
  label,
  defaultValue,
  ...props
}: { name: string; label: string; defaultValue?: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} className={TOUCH} defaultValue={defaultValue} {...props} />
    </div>
  );
}

function PhoneField({
  name,
  label,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <TextField
      name={name}
      label={label}
      type="tel"
      inputMode="tel"
      autoComplete="off"
      placeholder="+56912345678"
      pattern={PHONE_PATTERN}
      title={PHONE_HINT}
      defaultValue={defaultValue}
      required={required}
    />
  );
}

// An end of the trip: a saved site or another address.
function EndFields({
  kind,
  title,
  sites,
  values,
  reset,
}: {
  kind: "origin" | "destination";
  title: string;
  sites: RequestSite[];
  values: Values;
  reset: string;
}) {
  const siteId = useId();
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-2 font-medium">{title}</legend>
      <div className="flex flex-col gap-2">
        <Label htmlFor={siteId}>Sitio guardado</Label>
        <select
          key={reset}
          id={siteId}
          name={`${kind}Site`}
          className={TOUCH_SELECT}
          defaultValue={values[`${kind}Site`] ?? ""}
        >
          <option value="">{OTHER_ADDRESS}</option>
          {sites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </div>
      <TextField
        name={`${kind}Address`}
        label="Otra dirección (solo si no eliges un sitio)"
        placeholder="Calle, número, comuna"
        autoComplete="off"
        maxLength={200}
        defaultValue={values[`${kind}Address`]}
      />
    </fieldset>
  );
}

export function RequestFields({
  values,
  sites,
  clients,
}: {
  values: Values;
  sites: RequestSite[];
  clients?: { id: string; name: string }[];
}) {
  const clientSelectId = useId();
  const cargoId = useId();
  const [clientId, setClientId] = useState(values.clientId ?? "");
  const [rows, setRows] = useState(() => noticeRows(values));
  const offered = sitesOf(sites, clients ? clientId : undefined);

  return (
    <div className="flex flex-col gap-6">
      {clients && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={clientSelectId}>Cliente</Label>
          <select
            id={clientSelectId}
            name="clientId"
            className={TOUCH_SELECT}
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            required
          >
            <option value="">Elige un cliente</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <EndFields kind="origin" title="Origen" sites={offered} values={values} reset={clientId} />
      <EndFields
        kind="destination"
        title="Destino"
        sites={offered}
        values={values}
        reset={clientId}
      />
      <TextField
        name="pickupAt"
        label="Fecha y hora de retiro (hora de Santiago)"
        type="datetime-local"
        defaultValue={values.pickupAt}
        required
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={cargoId}>Descripción de la carga</Label>
        <textarea
          id={cargoId}
          name="cargo"
          rows={3}
          maxLength={1000}
          className={TEXT_AREA}
          defaultValue={values.cargo}
          required
        />
      </div>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-medium">Responsable en origen</legend>
        <TextField
          name="originName"
          label="Nombre"
          autoComplete="off"
          maxLength={120}
          defaultValue={values.originName}
          required
        />
        <PhoneField
          name="originPhone"
          label="Teléfono"
          defaultValue={values.originPhone}
          required
        />
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-medium">Responsable en destino</legend>
        <TextField
          name="destinationName"
          label="Nombre"
          autoComplete="off"
          maxLength={120}
          defaultValue={values.destinationName}
          required
        />
        <PhoneField
          name="destinationPhone"
          label="Teléfono"
          defaultValue={values.destinationPhone}
          required
        />
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 font-medium">Contactos de aviso</legend>
        <p className="text-muted-foreground text-sm">
          Reciben los avisos del viaje. Agrega al menos uno (hasta {MAX_NOTICES}).
        </p>
        {Array.from({ length: rows }, (_, index) => index + 1).map((row) => (
          <div key={row} className="flex flex-col gap-4">
            <TextField
              name={`avisoName${row}`}
              label={`Nombre del aviso ${row}`}
              autoComplete="off"
              maxLength={120}
              defaultValue={values[`avisoName${row}`]}
              required={row === 1}
            />
            <PhoneField
              name={`avisoPhone${row}`}
              label={`Teléfono del aviso ${row}`}
              defaultValue={values[`avisoPhone${row}`]}
              required={row === 1}
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className={TOUCH}
            disabled={rows >= MAX_NOTICES}
            onClick={() => setRows((current) => nextRows(current, 1))}
          >
            Agregar otro aviso
          </Button>
          <Button
            type="button"
            variant="outline"
            className={TOUCH}
            disabled={rows <= 1}
            onClick={() => setRows((current) => nextRows(current, -1))}
          >
            Quitar último aviso
          </Button>
        </div>
      </fieldset>
    </div>
  );
}

// Files a transport request. Operations choose the client (`clients`); a client files for its own
// organization. After an answer the form is rebuilt with what was typed so a refused attempt keeps
// it; the key stays the same until the request is filed, so a retry never files it twice.
export function RequestForm({
  action,
  sites,
  clients,
}: {
  action: Action;
  sites: RequestSite[];
  clients?: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const values = state.values ?? {};
  const key = keyFor(state);

  return (
    <form
      action={formAction}
      onSubmit={(event) => fillKey(event.currentTarget)}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="creationKey" value={key} />
      <div key={state.attempt}>
        <RequestFields values={values} sites={sites} clients={clients} />
      </div>
      {state.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state.done && (
        <p role="status" className="text-sm">
          {state.done}
        </p>
      )}
      <Button type="submit" className={`${TOUCH} w-full`} disabled={pending}>
        {pending ? "Enviando…" : "Enviar solicitud"}
      </Button>
    </form>
  );
}
