"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { assignVehicle, unassignVehicle, type DriverVehicleState } from "@/lib/drivers/actions";
import { kindLabel } from "@/lib/vehicles/kinds";

const initialState: DriverVehicleState = { attempt: 0 };
const SELECT_CLASS =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-3";

function Answer({ state }: { state: DriverVehicleState }) {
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

// Adds one vehicle to the ones the driver already holds.
export function AssignForm({
  driverId,
  vehicles,
}: {
  driverId: string;
  vehicles: { id: string; plate: string; kind: string }[];
}) {
  const [state, formAction, pending] = useActionState(assignVehicle, initialState);
  const id = useId();

  return (
    <form action={formAction} className="flex flex-col gap-3" key={state.attempt}>
      <input type="hidden" name="driverId" value={driverId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-vehicle`}>Vehículo</Label>
        <select
          id={`${id}-vehicle`}
          name="vehicleId"
          defaultValue=""
          required
          className={SELECT_CLASS}
        >
          <option value="">Elige un vehículo</option>
          {vehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.plate} · {kindLabel(vehicle.kind)}
            </option>
          ))}
        </select>
      </div>
      <Answer state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Asignando…" : "Asignar vehículo"}
      </Button>
    </form>
  );
}

// Closes the assignment: the history of the vehicle with this driver stays.
export function RemoveForm({ driverId, vehicleId }: { driverId: string; vehicleId: string }) {
  const [state, formAction, pending] = useActionState(unassignVehicle, initialState);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="driverId" value={driverId} />
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <Answer state={state} />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Quitando…" : "Quitar"}
      </Button>
    </form>
  );
}
