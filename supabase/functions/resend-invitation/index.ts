// Edge Function entry point (MVP-70). The platform provides these variables.
import { createClient } from "@supabase/supabase-js";
import { handleResend } from "./handler.ts";
import { createResendDeps } from "./supabase-deps.ts";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

const url = required("SUPABASE_URL");
const anonKey = required("SUPABASE_ANON_KEY");
const serviceRoleKey = required("SUPABASE_SERVICE_ROLE_KEY");
const auth = { persistSession: false, autoRefreshToken: false };

const deps = createResendDeps(createClient(url, serviceRoleKey, { auth }), (token) =>
  createClient(url, anonKey, {
    auth,
    global: { headers: { Authorization: `Bearer ${token}` } },
  }),
);

Deno.serve((request) => handleResend(request, deps));
