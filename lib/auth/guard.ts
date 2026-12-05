import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "../supabase/server";
import { readProfile, type UserRole } from "./profile";
import { readUser } from "./user";

// Shared by a layout and its page, so one request reads the session once.
const readAccess = cache(async () => {
  const supabase = await createClient();
  const { user, unavailable } = await readUser(supabase);
  const profile = user ? await readProfile(supabase, user.id) : null;
  return { supabase, user, unavailable, profile };
});

// Every page of a role area calls this: layouts do not run again on client navigation.
// This protects the interface only; row level security and the functions protect the data.
export async function requireRole(role: UserRole) {
  const { supabase, user, unavailable, profile } = await readAccess();
  if (unavailable || profile?.status === "unavailable") {
    return { status: "unavailable" as const };
  }
  if (!user) {
    redirect("/login");
  }
  // The home page explains a missing or disabled profile and forwards any other role.
  if (profile?.status !== "ok" || profile.profile.role !== role) {
    redirect("/");
  }
  return { status: "ok" as const, supabase, user, profile: profile.profile };
}
