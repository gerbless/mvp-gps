import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

// Message of the error Next.js throws when cookies are written from a Server Component.
const READONLY_COOKIES_MESSAGE = "Cookies can only be modified in a Server Action or Route Handler";

function isReadonlyCookiesError(error: unknown) {
  return error instanceof Error && error.message.includes(READONLY_COOKIES_MESSAGE);
}

export async function createClient() {
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch (error) {
          // Server Components cannot write cookies. Session refresh belongs to
          // the Next.js proxy, which is added together with authentication.
          if (!isReadonlyCookiesError(error)) {
            throw error;
          }
        }
      },
    },
  });
}
