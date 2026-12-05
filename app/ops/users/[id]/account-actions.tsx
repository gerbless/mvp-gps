"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { resendAccess, setUserActive, type AdminState } from "@/lib/users/admin";

const initialState: AdminState = { attempt: 0 };

function Action({
  action,
  fields,
  label,
}: {
  action: (state: AdminState, data: FormData) => Promise<AdminState>;
  fields: Record<string, string>;
  label: string;
}) {
  const [state, submit, pending] = useActionState(action, initialState);

  return (
    <form action={submit} className="flex flex-col gap-2">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Enviando…" : label}
      </Button>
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
    </form>
  );
}

export function AccountActions({
  id,
  active,
  passwordChosen,
}: {
  id: string;
  active: boolean;
  passwordChosen: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {active && !passwordChosen && (
        <Action action={resendAccess} fields={{ id }} label="Reenviar invitación" />
      )}
      <Action
        action={setUserActive}
        fields={{ id, active: String(!active) }}
        label={active ? "Desactivar cuenta" : "Reactivar cuenta"}
      />
    </div>
  );
}
