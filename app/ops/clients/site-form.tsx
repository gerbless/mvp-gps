"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ClientState } from "@/lib/clients/actions";
import type { ListedSite } from "@/lib/clients/read";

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

// Creates a site of `clientId`, or edits `site`. The client of a site never changes.
export function SiteForm({
  action,
  clientId,
  site,
  submit,
  busy,
}: {
  action: Action;
  clientId: string;
  site?: ListedSite;
  submit: string;
  busy: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const values = state.values ?? {
    name: site?.name ?? "",
    address: site?.address ?? "",
    lat: site?.lat == null ? "" : String(site.lat),
    lng: site?.lng == null ? "" : String(site.lng),
  };

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="clientId" value={clientId} />
      {site && <input type="hidden" name="id" value={site.id} />}
      <div key={state.attempt} className="flex flex-col gap-4">
        <Field
          name="name"
          label="Nombre del sitio"
          maxLength={120}
          defaultValue={values.name}
          required
        />
        <Field name="address" label="Dirección (opcional)" defaultValue={values.address} />
        <div className="grid grid-cols-2 gap-4">
          <Field
            name="lat"
            label="Latitud (opcional)"
            inputMode="decimal"
            placeholder="-33.4489"
            autoComplete="off"
            defaultValue={values.lat}
          />
          <Field
            name="lng"
            label="Longitud (opcional)"
            inputMode="decimal"
            placeholder="-70.6693"
            autoComplete="off"
            defaultValue={values.lng}
          />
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
