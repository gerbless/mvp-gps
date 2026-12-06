"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ClientState } from "@/lib/clients/actions";

const initialState: ClientState = { attempt: 0 };

type Action = (state: ClientState, data: FormData) => Promise<ClientState>;

function Field({
  name,
  label,
  defaultValue,
  ...props
}: { name: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={defaultValue} {...props} />
    </div>
  );
}

// Creates or edits a client. `values` are the stored ones; after an answer the form is rebuilt
// with what was typed so a refused attempt keeps it.
export function ClientForm({
  action,
  client,
  submit,
  busy,
}: {
  action: Action;
  client?: { id: string; name: string; rut: string };
  submit: string;
  busy: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const values = state.values ?? { name: client?.name ?? "", rut: client?.rut ?? "" };

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {client && <input type="hidden" name="id" value={client.id} />}
      <div key={state.attempt} className="flex flex-col gap-4">
        <Field name="name" label="Nombre" maxLength={120} defaultValue={values.name} required />
        <Field
          name="rut"
          label="RUT"
          placeholder="76.123.456-7"
          autoComplete="off"
          maxLength={20}
          defaultValue={values.rut}
          required
        />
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
