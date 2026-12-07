"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/ui/select-class";
import { PHONE_HINT, PHONE_PATTERN } from "@/lib/phone";
import { onboardUser, type OnboardState, type OnboardValues } from "@/lib/users/onboard";

type Organization = { id: string; name: string };

const initialState: OnboardState = { attempt: 0 };
function TextField({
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

// The selects stay uncontrolled: React resets the form after each answer, and a reset only
// restores a select to its default value.
export function OnboardFields({
  organizations,
  values,
}: {
  organizations: Organization[];
  values: OnboardValues;
}) {
  const [role, setRole] = useState(values.role ?? "");
  const [organization, setOrganization] = useState(values.organization ?? "");

  return (
    <>
      <TextField
        name="email"
        label="Email"
        type="email"
        autoComplete="off"
        defaultValue={values.email}
        required
      />
      <TextField
        name="fullName"
        label="Nombre completo"
        autoComplete="off"
        maxLength={120}
        defaultValue={values.fullName}
        required
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor="role">Rol</Label>
        <select
          id="role"
          name="role"
          className={SELECT_CLASS}
          defaultValue={role}
          onChange={(event) => setRole(event.target.value)}
          required
        >
          <option value="">Elige un rol</option>
          <option value="cliente">Cliente</option>
          <option value="conductor">Conductor</option>
          <option value="operaciones">Operaciones</option>
        </select>
      </div>
      {role === "cliente" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="organization">Organización</Label>
          <select
            id="organization"
            name="organization"
            className={SELECT_CLASS}
            defaultValue={organization}
            onChange={(event) => setOrganization(event.target.value)}
            required
          >
            <option value="">Elige una organización</option>
            {organizations.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value="new">Crear una organización nueva</option>
          </select>
        </div>
      )}
      {role === "cliente" && organization === "new" && (
        <>
          <TextField
            name="clientName"
            label="Nombre de la organización"
            maxLength={120}
            defaultValue={values.clientName}
            required
          />
          <TextField
            name="clientRut"
            label="RUT de la organización"
            placeholder="76.123.456-7"
            autoComplete="off"
            maxLength={20}
            defaultValue={values.clientRut}
            required
          />
        </>
      )}
      {role === "conductor" && (
        <TextField
          name="phone"
          label="Teléfono"
          type="tel"
          placeholder="+56912345678"
          autoComplete="off"
          pattern={PHONE_PATTERN}
          title={PHONE_HINT}
          defaultValue={values.phone}
          required
        />
      )}
    </>
  );
}

export function OnboardForm({
  organizations,
  role,
}: {
  organizations: Organization[];
  // The role to start with, before anything has been answered.
  role?: string;
}) {
  const [state, action, pending] = useActionState(onboardUser, initialState);

  return (
    <form action={action} className="flex flex-col gap-4">
      {/* Rebuilt after each answer: React resets the form and a select would lose its value. */}
      <div key={state.attempt} className="flex flex-col gap-4">
        <OnboardFields organizations={organizations} values={state.values ?? { role }} />
      </div>
      {state.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state.sentTo && (
        <p role="status" className="text-sm">
          Enviamos la invitación a {state.sentTo}.
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando…" : "Enviar invitación"}
      </Button>
    </form>
  );
}
