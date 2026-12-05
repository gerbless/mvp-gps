"use server";

import { redirect } from "next/navigation";
import { createClient } from "../supabase/server";
import { isServiceFailure } from "./errors";
import { readUser } from "./user";
import { validateCredentials, validateNewPassword, validatePasswordChange } from "./validation";

export type FormState = { error?: string; email?: string };

const REJECTED_PASSWORD = "No se pudo guardar la contraseña. Prueba con una distinta.";
const CHANGE_REFUSALS = new Map([
  ["current_password_invalid", "La contraseña actual no es correcta."],
  ["same_password", "La contraseña nueva debe ser distinta de la actual."],
  ["reauthentication_needed", "Cierra la sesión, vuelve a entrar e intenta de nuevo."],
]);
const SERVICE_FAILURE = "No pudimos conectar con el servicio. Intenta de nuevo en unos minutos.";
// Supabase answers with these when the session did not come from an invitation.
const NOT_AN_INVITATION = new Set(["current_password_required", "reauthentication_needed"]);

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

export async function signIn(_state: FormState, data: FormData): Promise<FormState> {
  const email = field(data, "email").trim();
  const password = field(data, "password");
  const invalid = validateCredentials(email, password);
  if (invalid) {
    return { error: invalid, email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error && isServiceFailure(error)) {
    return { error: SERVICE_FAILURE, email };
  }
  if (error) {
    // A single message, so the form does not reveal whether the email exists.
    return { error: "Email o contraseña incorrectos.", email };
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  // An error does not always mean the session survived: a revoked token is removed anyway.
  const stillSignedIn =
    !!error && (isServiceFailure(error) || !!(await supabase.auth.getSession()).data.session);
  redirect(stillSignedIn ? "/?error=signout" : "/login");
}

export async function setPassword(_state: FormState, data: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return { error: SERVICE_FAILURE };
  }
  if (!user) {
    redirect("/login");
  }

  const password = field(data, "password");
  const invalid = validateNewPassword(password, field(data, "confirmation"));
  if (invalid) {
    return { error: invalid };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error && isServiceFailure(error)) {
    return { error: SERVICE_FAILURE };
  }
  if (error?.code && NOT_AN_INVITATION.has(error.code)) {
    return {
      error: "Esta pantalla solo sirve para activar una invitación. Tu contraseña no cambió.",
    };
  }
  if (error) {
    return { error: REJECTED_PASSWORD };
  }
  redirect("/");
}

export async function changePassword(_state: FormState, data: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  if (unavailable) {
    return { error: SERVICE_FAILURE };
  }
  if (!user) {
    redirect("/login");
  }

  const current = field(data, "current");
  const password = field(data, "password");
  const invalid = validatePasswordChange(current, password, field(data, "confirmation"));
  if (invalid) {
    return { error: invalid };
  }

  const { error } = await supabase.auth.updateUser({ password, current_password: current });
  if (error && isServiceFailure(error)) {
    return { error: SERVICE_FAILURE };
  }
  if (error) {
    return { error: CHANGE_REFUSALS.get(error.code ?? "") ?? REJECTED_PASSWORD };
  }
  redirect("/?notice=password");
}
