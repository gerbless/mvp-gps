"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/ui/select-class";
import { EXCEPTION_RULES, INCIDENT_TYPES, ruleLabel } from "@/lib/trips/records";
import type { RecordState } from "@/lib/trips/record-actions";

type Action = (state: RecordState, data: FormData) => Promise<RecordState>;

const initialState: RecordState = { attempt: 0 };
const MAX_TEXT = 500;
const TEXT_AREA =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border px-3 py-2 text-base outline-none focus-visible:ring-3 md:text-sm";

function Answer({ state }: { state: RecordState }) {
  return (
    <>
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
    </>
  );
}

// Registers an incident of the trip. `clientKey` is made by the server on each render of the page,
// so sending the same form twice registers it once; the page is refreshed with a new one after it.
export function IncidentForm({
  tripId,
  clientKey,
  register,
}: {
  tripId: string;
  clientKey: string;
  register: Action;
}) {
  const typeId = useId();
  const descriptionId = useId();
  const [state, action, pending] = useActionState(register, initialState);

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="tripId" value={tripId} />
      <input type="hidden" name="clientKey" value={clientKey} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={typeId}>Tipo de incidencia</Label>
        <select
          key={`type-${state.attempt}`}
          id={typeId}
          name="type"
          className={SELECT_CLASS}
          defaultValue={state.values?.type ?? ""}
          required
        >
          <option value="" disabled>
            Elige un tipo
          </option>
          {INCIDENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={descriptionId}>Qué pasó</Label>
        <textarea
          key={`description-${state.attempt}`}
          id={descriptionId}
          name="description"
          rows={3}
          maxLength={MAX_TEXT}
          className={TEXT_AREA}
          defaultValue={state.values?.description}
          required
        />
      </div>
      <Answer state={state} />
      <Button type="submit" size="sm" disabled={pending} className="self-start">
        {pending ? "Registrando…" : "Registrar incidencia"}
      </Button>
    </form>
  );
}

// Authorizes an exception of one of the rules not authorized yet. Whoever authorizes is the person
// signed in; the database decides who may.
export function ExceptionForm({
  tripId,
  rules,
  authorize,
}: {
  tripId: string;
  rules: readonly string[];
  authorize: Action;
}) {
  const ruleId = useId();
  const reasonId = useId();
  const [state, action, pending] = useActionState(authorize, initialState);

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="tripId" value={tripId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ruleId}>Regla que se exceptúa</Label>
        <select
          key={`rule-${state.attempt}`}
          id={ruleId}
          name="rule"
          className={SELECT_CLASS}
          defaultValue={state.values?.rule ?? ""}
          required
        >
          <option value="" disabled>
            Elige una regla
          </option>
          {EXCEPTION_RULES.filter((rule) => rules.includes(rule)).map((rule) => (
            <option key={rule} value={rule}>
              {ruleLabel(rule)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={reasonId}>Motivo</Label>
        <textarea
          key={`reason-${state.attempt}`}
          id={reasonId}
          name="reason"
          rows={3}
          maxLength={MAX_TEXT}
          className={TEXT_AREA}
          defaultValue={state.values?.reason}
          required
        />
      </div>
      <Answer state={state} />
      <Button type="submit" size="sm" disabled={pending} className="self-start">
        {pending ? "Autorizando…" : "Autorizar excepción"}
      </Button>
    </form>
  );
}
