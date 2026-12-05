import type { createClient } from "../supabase/server";
import { reportServiceFailure } from "./errors";

type Client = Awaited<ReturnType<typeof createClient>>;

// During an outage Supabase returns no user, which must not be read as "signed out".
export async function readUser(supabase: Client) {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  return { user, unavailable: !user && !!error && reportServiceFailure("read-user", error) };
}
