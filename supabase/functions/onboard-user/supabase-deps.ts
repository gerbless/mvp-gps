// Connects the onboarding rules to Supabase. `admin` uses the service role key.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OnboardDeps } from "./handler.ts";

type Failure = { name?: string; code?: string; status?: number; message?: string };

// Anything else from Auth means the token itself was refused.
function isServiceFailure({ name, status = 0 }: Failure) {
  return (
    name === "AuthRetryableFetchError" ||
    name === "AuthUnknownError" ||
    status === 429 ||
    status >= 500
  );
}

export function createDeps(
  admin: SupabaseClient,
  forToken: (token: string) => SupabaseClient,
): OnboardDeps {
  return {
    async findCaller(token) {
      const caller = forToken(token);
      const { data, error } = await caller.auth.getUser(token);
      if (error && isServiceFailure(error)) {
        throw error;
      }
      if (!data.user) {
        return "unauthenticated";
      }
      // Read with the caller's own token, so row level security applies.
      const profile = await caller
        .from("profiles")
        .select("role, active")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profile.error) {
        throw profile.error;
      }
      return profile.data?.active && profile.data.role === "operaciones"
        ? "operations"
        : "forbidden";
    },

    async findAccount(email) {
      const { data, error } = await admin.rpc("account_id", { p_email: email });
      if (error) {
        throw error;
      }
      return data ?? null;
    },

    async organizationExists(id) {
      const { data, error } = await admin.from("clients").select("id").eq("id", id).maybeSingle();
      if (error) {
        throw error;
      }
      return !!data;
    },

    async organizationNameTaken(name) {
      const { data, error } = await admin.rpc("organization_name_taken", { p_name: name });
      if (error) {
        throw error;
      }
      return data === true;
    },

    async releaseAccount(userId) {
      const { data, error } = await admin.rpc("release_orphan_account", { p_user_id: userId });
      if (error) {
        throw error;
      }
      if (
        data !== "released" &&
        data !== "in_use" &&
        data !== "recent" &&
        data !== "activated" &&
        data !== "blocked"
      ) {
        throw new Error("unexpected release_orphan_account answer");
      }
      return data;
    },

    async invite(email, requestId) {
      // Auth keeps this from the request that created the account.
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { onboarding_request: requestId },
      });
      if (error?.code === "email_exists") {
        return { status: "exists" };
      }
      if (error?.status === 429) {
        return { status: "rate_limited" };
      }
      if (error?.code === "validation_failed" || error?.code === "email_address_invalid") {
        return { status: "invalid_email" };
      }
      if (error || !data.user) {
        throw error;
      }
      return { status: "invited", userId: data.user.id };
    },

    async saveRecords(userId, input) {
      const { error } = await admin.rpc("onboard_user_records", {
        p_user_id: userId,
        p_full_name: input.fullName,
        p_role: input.role,
        p_phone: input.phone,
        p_client_id: input.clientId,
        p_client_name: input.clientName,
        p_client_rut: input.clientRut,
      });
      if (!error) {
        return "saved";
      }
      if (error.code === "23505" && error.message.includes("clients_name_unique")) {
        return "organization_exists";
      }
      if (error.code === "LT001" || error.message.includes("profiles_pkey")) {
        return "has_profile";
      }
      if (error.message.includes("profiles_client_id_fkey")) {
        return "organization_missing";
      }
      throw error;
    },

    async discardAccount(userId, requestId) {
      const { data, error } = await admin.rpc("discard_account", {
        p_user_id: userId,
        p_request: requestId,
      });
      if (error) {
        throw error;
      }
      if (data !== "discarded" && data !== "in_use" && data !== "not_owned") {
        throw new Error("unexpected discard_account answer");
      }
      return data;
    },

    // Ids only, so a removed account can be traced without personal data.
    logRelease(userId, requestId) {
      console.info("Onboarding removed an account without profile", { userId, requestId });
    },

    // Messages are left out: they may carry personal data.
    log(operation, error) {
      const { name, code, status } = (error ?? {}) as Failure;
      console.error("Onboarding failure", { operation, name, code, status });
    },
  };
}
