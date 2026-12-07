"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/ui/select-class";
import type { VehicleState } from "@/lib/vehicles/actions";
import { VEHICLE_KINDS } from "@/lib/vehicles/kinds";
import { PLATE_HINT, PLATE_PATTERN } from "@/lib/vehicles/plate";

const initialState: VehicleState = { attempt: 0 };

type Action = (state: VehicleState, data: FormData) => Promise<VehicleState>;

// Creates or edits a vehicle. `vehicle` holds the stored values; after an answer the form is
// rebuilt with what was typed so a refused attempt keeps it. The selects stay uncontrolled: React
// resets the form after each answer, and a reset only restores a select to its default value.
export function VehicleForm({
  action,
  vehicle,
  submit,
  busy,
}: {
  action: Action;
  vehicle?: { id: string; plate: string; kind: string };
  submit: string;
  busy: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const plateId = useId();
  const kindId = useId();
  const values = state.values ?? { plate: vehicle?.plate ?? "", kind: vehicle?.kind ?? "" };

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {vehicle && <input type="hidden" name="id" value={vehicle.id} />}
      <div key={state.attempt} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={plateId}>Patente</Label>
          <Input
            id={plateId}
            name="plate"
            placeholder="AB-1234"
            autoComplete="off"
            maxLength={20}
            pattern={PLATE_PATTERN}
            title={PLATE_HINT}
            defaultValue={values.plate}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={kindId}>Tipo</Label>
          <select
            id={kindId}
            name="kind"
            className={SELECT_CLASS}
            defaultValue={values.kind}
            required
          >
            <option value="">Elige un tipo</option>
            {VEHICLE_KINDS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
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
      <Button type="submit" disabled={pending}>
        {pending ? busy : submit}
      </Button>
    </form>
  );
}
