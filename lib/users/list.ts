import { logAuthFailure } from "../auth/errors";
import type { UserRole } from "../auth/profile";
import type { createClient } from "../supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export type ListedUser = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  client_id: string | null;
  organization: string | null;
  active: boolean;
  // Whether the person chose a password: until then the account is only invited.
  password_chosen: boolean;
};

export function userState(user: Pick<ListedUser, "active" | "password_chosen">) {
  if (!user.active) {
    return "Desactivado";
  }
  return user.password_chosen ? "Activo" : "Invitado";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The database function answers only to an active operations profile. Null when unreadable.
async function readUsers(supabase: Client, userId?: string) {
  const { data, error, status } = await (userId
    ? supabase.rpc("list_users", { p_user_id: userId })
    : supabase.rpc("list_users"));
  if (error) {
    logAuthFailure("list-users", { name: error.code, status });
    return null;
  }
  return data as ListedUser[];
}

export function listUsers(supabase: Client) {
  return readUsers(supabase);
}

// Undefined when there is no such user, null when unreadable.
export async function findUser(supabase: Client, userId: string) {
  if (!UUID.test(userId)) {
    return undefined;
  }
  const users = await readUsers(supabase, userId);
  return users && users[0];
}
