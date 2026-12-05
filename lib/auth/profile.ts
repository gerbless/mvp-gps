import type { createClient } from "../supabase/server";
import { logAuthFailure } from "./errors";

type Client = Awaited<ReturnType<typeof createClient>>;

// Mirrors the user_role enum in the database.
export type UserRole = "operaciones" | "cliente" | "conductor";

export type Profile = { fullName: string; role: UserRole; clientId: string | null };

export type ProfileResult =
  { status: "ok"; profile: Profile } | { status: "missing" | "inactive" | "unavailable" };

// Reads with the person's own session, so row level security applies. This is for the
// interface only: the database decides what each role can do.
export async function readProfile(supabase: Client, userId: string): Promise<ProfileResult> {
  const { data, error, status } = await supabase
    .from("profiles")
    .select("full_name, role, client_id, active")
    .eq("id", userId)
    .maybeSingle();

  // Any failed read is unknown, never "this account has no role".
  if (error) {
    logAuthFailure("read-profile", { name: error.code, status });
    return { status: "unavailable" };
  }
  if (!data) {
    return { status: "missing" };
  }
  if (!data.active) {
    return { status: "inactive" };
  }
  return {
    status: "ok",
    profile: { fullName: data.full_name, role: data.role, clientId: data.client_id },
  };
}
