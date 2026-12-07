"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/ui/select-class";
import { PHONE_HINT, PHONE_PATTERN } from "@/lib/phone";
import { updateUser, type AdminState } from "@/lib/users/admin";
import type { ListedUser } from "@/lib/users/list";

const initialState: AdminState = { attempt: 0 };

export function EditUserForm({
  user,
  organizations,
}: {
  user: ListedUser;
  organizations: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(updateUser, initialState);
  const values = state.values ?? {
    fullName: user.full_name,
    phone: user.phone ?? "",
    organization: user.client_id ?? "",
  };

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={user.id} />
      {/* Rebuilt after each answer: React resets the form and a select would lose its value. */}
      <div key={state.attempt} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="fullName">Nombre completo</Label>
          <Input
            id="fullName"
            name="fullName"
            maxLength={120}
            defaultValue={values.fullName}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="phone">
            {user.role === "conductor" ? "Teléfono" : "Teléfono (opcional)"}
          </Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            placeholder="+56912345678"
            pattern={PHONE_PATTERN}
            title={PHONE_HINT}
            defaultValue={values.phone}
            required={user.role === "conductor"}
          />
        </div>
        {user.role === "cliente" && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="organization">Organización</Label>
            <select
              id="organization"
              name="organization"
              className={SELECT_CLASS}
              defaultValue={values.organization}
              required
            >
              {organizations.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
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
        {pending ? "Guardando…" : "Guardar cambios"}
      </Button>
    </form>
  );
}
