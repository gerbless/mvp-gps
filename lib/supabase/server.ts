import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isRejection } from "../auth/errors";
import { getSupabaseEnv } from "./env";

// Message of the error Next.js throws when cookies are written from a Server Component.
const READONLY_COOKIES_MESSAGE = "Cookies can only be modified in a Server Action or Route Handler";

function isReadonlyCookiesError(error: unknown) {
  return error instanceof Error && error.message.includes(READONLY_COOKIES_MESSAGE);
}

async function leavesSessionInDoubt(response: Response) {
  if (response.ok) {
    return false;
  }
  const body = await response
    .clone()
    .json()
    .catch(() => null);
  const code = [body?.error_code, body?.code].find((value) => typeof value === "string");
  return !isRejection({ status: response.status, code });
}

// `endingSession` is for signing out, which removes the session whatever Auth answers.
export async function createClient({ endingSession = false } = {}) {
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  // The library drops the session after any refresh it will not retry, even a rate limit.
  let inDoubt = false;
  const watchRefresh: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    if (String(input).includes("grant_type=refresh_token")) {
      inDoubt = await leavesSessionInDoubt(response);
    }
    return response;
  };

  return createServerClient(url, anonKey, {
    global: { fetch: watchRefresh },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        if (inDoubt && !endingSession && cookiesToSet.every(({ value }) => !value)) {
          return;
        }
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch (error) {
          // Server Components cannot write cookies. `proxy.ts` renews the session before them.
          if (!isReadonlyCookiesError(error)) {
            throw error;
          }
        }
      },
    },
  });
}
