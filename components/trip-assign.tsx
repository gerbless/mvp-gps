"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { SELECT_CLASS } from "@/components/ui/select-class";
import type { AssignState } from "@/lib/trips/assign";
import type { Assignable } from "@/lib/trips/assignable";

type Action = (state: AssignState, data: FormData) => Promise<AssignState>;

const initialState: AssignState = { attempt: 0 };

// What operations does with a pending trip: choose a free driver and a free vehicle. The database
// decides what is allowed; this only asks. Once assigned, the page is refreshed and this goes away.
export function TripAssign({
  tripId,
  options,
  assign,
}: {
  tripId: string;
  options: Pick<Assignable, "drivers" | "vehicles">;
  assign: Action;
}) {
  const driverId = useId();
  const vehicleId = useId();
  const [state, action, pending] = useActionState(assign, initialState);
  const missing =
    options.drivers.length === 0
      ? "No hay conductores disponibles."
      : options.vehicles.length === 0
        ? "No hay vehículos disponibles."
        : null;

  if (missing) {
    return <p className="text-muted-foreground text-sm">{missing}</p>;
  }

  return (
    <form action={action} className="flex min-w-48 flex-col gap-2">
      <input type="hidden" name="tripId" value={tripId} />
      <label htmlFor={driverId} className="sr-only">
        Conductor
      </label>
      <select
        key={`driver-${state.attempt}`}
        id={driverId}
        name="driverId"
        className={SELECT_CLASS}
        defaultValue=""
        required
      >
        <option value="" disabled>
          Conductor
        </option>
        {options.drivers.map((driver) => (
          <option key={driver.id} value={driver.id}>
            {driver.name}
          </option>
        ))}
      </select>
      <label htmlFor={vehicleId} className="sr-only">
        Vehículo
      </label>
      <select
        key={`vehicle-${state.attempt}`}
        id={vehicleId}
        name="vehicleId"
        className={SELECT_CLASS}
        defaultValue=""
        required
      >
        <option value="" disabled>
          Vehículo
        </option>
        {options.vehicles.map((vehicle) => (
          <option key={vehicle.id} value={vehicle.id}>
            {vehicle.plate}
          </option>
        ))}
      </select>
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
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Asignando…" : "Asignar"}
      </Button>
    </form>
  );
}
