"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PHONE_HINT, PHONE_PATTERN } from "@/lib/phone";
import { updateProfile, type ProfileState, type ProfileValues } from "@/lib/users/profile";

const initialState: ProfileState = { attempt: 0 };

export function ProfileForm({
  saved,
  phoneRequired,
}: {
  saved: ProfileValues;
  phoneRequired: boolean;
}) {
  const [state, action, pending] = useActionState(updateProfile, initialState);
  const shown = state.values ?? saved;

  return (
    // React resets a form after its action, so it is rebuilt with the values to show.
    <form key={state.attempt} action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="fullName">Nombre completo</Label>
        <Input
          id="fullName"
          name="fullName"
          defaultValue={shown.fullName}
          autoComplete="name"
          maxLength={120}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">{phoneRequired ? "Teléfono" : "Teléfono (opcional)"}</Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          defaultValue={shown.phone}
          autoComplete="tel"
          placeholder="+56912345678"
          pattern={PHONE_PATTERN}
          title={PHONE_HINT}
          required={phoneRequired}
        />
      </div>
      {state.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm">
          Tus datos se guardaron.
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Guardando…" : "Guardar cambios"}
      </Button>
    </form>
  );
}
