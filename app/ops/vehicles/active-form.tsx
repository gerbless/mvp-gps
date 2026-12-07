"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { setVehicleActive, type VehicleState } from "@/lib/vehicles/actions";

const initialState: VehicleState = { attempt: 0 };

// Deactivates an active vehicle and reactivates an inactive one. It is never deleted: trips and
// assignments refer to it.
export function ActiveForm({ id, active }: { id: string; active: boolean }) {
  const [state, formAction, pending] = useActionState(setVehicleActive, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={String(!active)} />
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
      <Button type="submit" variant={active ? "outline" : "default"} disabled={pending}>
        {pending ? "Guardando…" : active ? "Desactivar" : "Reactivar"}
      </Button>
    </form>
  );
}
