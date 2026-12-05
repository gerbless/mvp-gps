// Connects the resend rules to Supabase. `admin` uses the service role key.
import type { SupabaseClient } from "@supabase/supabase-js";
// The same caller check as onboarding.
import { createDeps } from "../onboard-user/supabase-deps.ts";
import type { ResendDeps } from "./handler.ts";

type Failure = { name?: string; code?: string; status?: number };

function outcome(error: Failure | null) {
  if (!error) {
    return "sent";
  }
  if (error.status === 429) {
    return "rate_limited";
  }
  if (error.code === "email_exists") {
    return "changed";
  }
  throw error;
}

export function createResendDeps(
  admin: SupabaseClient,
  forToken: (token: string) => SupabaseClient,
): ResendDeps {
  return {
    findCaller: (token) => createDeps(admin, forToken).findCaller(token),

    async findAccess(userId) {
      const { data, error } = await admin.rpc("account_access", { p_user_id: userId });
      if (error) {
        throw error;
      }
      return data?.[0] ?? null;
    },

    async invite(email) {
      const { error } = await admin.auth.admin.inviteUserByEmail(email);
      return outcome(error);
    },

    async sendPasswordLink(email) {
      const { error } = await admin.auth.resetPasswordForEmail(email);
      return outcome(error);
    },

    // Messages are left out: they may carry personal data.
    log(operation, error) {
      const { name, code, status } = (error ?? {}) as Failure;
      console.error("Resend failure", { operation, name, code, status });
    },
  };
}
