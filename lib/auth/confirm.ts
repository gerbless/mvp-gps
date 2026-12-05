import { redirect } from "next/navigation";
import { createClient } from "../supabase/server";
import { logAuthFailure, reportServiceFailure } from "./errors";

const INVALID_LINK = "/login?error=invite";
const UNAVAILABLE = "/login?error=unavailable";

// `recovery` is how access is sent again once an invitation link was already opened.
const LINK_TYPES = ["invite", "recovery"] as const;

type Client = Awaited<ReturnType<typeof createClient>>;

// The application offers no password recovery: such a link only serves someone who has not
// chosen a password yet. Anyone else is signed out again.
async function refuseRecovery(supabase: Client) {
  let allowed = false;
  try {
    const { data, error } = await supabase.rpc("own_password_pending");
    if (error) {
      logAuthFailure("confirm-link", { name: error.code });
      return UNAVAILABLE;
    }
    allowed = data === true;
    return allowed ? null : INVALID_LINK;
  } finally {
    // Also when the check throws. The local session is removed even if Auth cannot be reached.
    if (!allowed) {
      await supabase.auth.signOut({ scope: "local" });
    }
  }
}

async function verifyAccessLink(type: (typeof LINK_TYPES)[number], tokenHash: string) {
  try {
    // A password link may have to end the session it opens, whatever Auth answers meanwhile.
    const supabase = await createClient({ endingSession: type === "recovery" });
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) {
      return reportServiceFailure("confirm-link", error) ? UNAVAILABLE : INVALID_LINK;
    }
    const refusal = type === "recovery" ? await refuseRecovery(supabase) : null;
    return refusal ?? "/auth/set-password";
  } catch (error) {
    logAuthFailure("confirm-link", error instanceof Error ? error : {});
    return UNAVAILABLE;
  }
}

// Entry point of the invitation link and of the link to create a password.
// Destinations are fixed on purpose: nothing in the link can redirect elsewhere.
export async function confirmAccessLink(request: Request): Promise<never> {
  const params = new URL(request.url).searchParams;
  const tokenHash = params.get("token_hash");
  const type = LINK_TYPES.find((known) => known === params.get("type"));
  if (!tokenHash || !type) {
    redirect(INVALID_LINK);
  }
  redirect(await verifyAccessLink(type, tokenHash));
}
