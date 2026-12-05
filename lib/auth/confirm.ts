import { redirect } from "next/navigation";
import { createClient } from "../supabase/server";
import { logAuthFailure, reportServiceFailure } from "./errors";

const INVALID_LINK = "/login?error=invite";
const UNAVAILABLE = "/login?error=unavailable";

async function verifyInvitation(tokenHash: string) {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "invite", token_hash: tokenHash });
    if (!error) {
      return "/auth/set-password";
    }
    return reportServiceFailure("confirm-invitation", error) ? UNAVAILABLE : INVALID_LINK;
  } catch (error) {
    logAuthFailure("confirm-invitation", error instanceof Error ? error : {});
    return UNAVAILABLE;
  }
}

// Destinations are fixed on purpose: nothing in the link can redirect elsewhere.
export async function confirmInvitation(request: Request): Promise<never> {
  const params = new URL(request.url).searchParams;
  const tokenHash = params.get("token_hash");
  if (!tokenHash || params.get("type") !== "invite") {
    redirect(INVALID_LINK);
  }
  redirect(await verifyInvitation(tokenHash));
}
